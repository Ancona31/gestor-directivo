import type { Metadata } from "next";
import { headers } from "next/headers";
import { Suspense } from "react";
import { Esqueleto, Icono } from "@/componentes/ui";
import { esRobotDeVistaPrevia } from "@/lib/dominio/quirofano/mesa/enlace-dia";
import { ipDelCliente } from "@/lib/servidor/origen";
import { programacionDelDiaDelEnlace } from "@/lib/servidor/quirofano/programacion-publica";
import { VolverAAbrir } from "./AlDia";
import { Vigente } from "./Vigente";
import "./dia.css";

/** Es también la vista previa de los mensajes: ni hospital, ni día, ni pacientes. */
export const metadata: Metadata = {
  title: "Programación quirúrgica",
  description: "Se abre con el enlace.",
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

/**
 * Enlace público de la programación oficial del día (1316; maqueta aprobada por Ángel el 25-dic, «Con
 * nombre completo»; docs/especificacion/quirofano-colegiada-mesa.md §11): sin cuenta ni clave, solo
 * lectura, hecha para el celular. Enseña la última versión liberada. Apagado, caducado o inventado se
 * ven igual y no enseñan nada. Sin caché, sin Referer y fuera de buscadores (lo pone el proxy).
 *
 * FRONTERA: la app no manda esto a nadie ni a ningún sistema del IMSS.
 */
export default function Pagina({ params }: PageProps<"/dia/[token]">) {
  return (
    <main className="dp">
      <Suspense fallback={<Esqueleto forma="bloque" className="mt-8 h-64 w-full" />}>
        <Contenido params={params} />
      </Suspense>
    </main>
  );
}

async function Contenido({ params }: { params: Promise<{ token: string }> }) {
  const [{ token }, cabeceras] = await Promise.all([params, headers()]);
  // El robot de la vista previa se queda con el título: ni siquiera se consulta la base.
  if (esRobotDeVistaPrevia(cabeceras.get("user-agent")))
    return <h1 data-vista-previa="">Programación quirúrgica</h1>;
  const datos = await programacionDelDiaDelEnlace(token, ipDelCliente(cabeceras));
  if (datos.estado === "publicada") return <Vigente token={token} datos={datos} />;
  const espera = datos.estado === "espera";
  return (
    <div className="dp-vacio" data-estado-publico={datos.estado}>
      <Icono nombre={espera ? "reloj" : "candado"} tamano={44} />
      <h1>{espera ? "Demasiadas consultas" : "Este enlace ya no está activo"}</h1>
      <p>
        {espera
          ? "Espera un minuto. Esta pantalla se vuelve a abrir sola."
          : "La programación de ese día terminó o el enlace se apagó. Pide el nuevo a quien te lo compartió."}
      </p>
      {espera ? <VolverAAbrir /> : null}
    </div>
  );
}

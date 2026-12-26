import type { Metadata } from "next";
import { headers } from "next/headers";
import { Suspense } from "react";
import { Esqueleto } from "@/componentes/ui";
import { esRobotDeVistaPrevia } from "@/lib/dominio/quirofano/mesa/enlace-dia";
import { GUION_ADELANTO, ID_ADELANTO, RUTA_ADELANTO } from "./adelanto";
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
 * Enlace público de la programación oficial del día (1334; maqueta aprobada por Ángel el 25-dic, «Con
 * nombre completo»; docs/especificacion/quirofano-colegiada-mesa.md §11): sin cuenta ni clave, solo
 * lectura, hecha para el celular. Enseña la última versión liberada. Apagado, caducado o inventado se
 * ven igual y no enseñan nada. Sin caché, sin Referer y fuera de buscadores (lo pone el proxy).
 *
 * Aquí no viene ningún dato: se piden aparte (api/quirofano/dia), sin esperar al programa de la página
 * (`adelanto.ts`), y se quitan cuando el enlace deja de abrir. Al robot de la vista previa se le entrega solo el título.
 *
 * FRONTERA: la app no manda esto a nadie ni a ningún sistema del IMSS.
 */
export default function Pagina({ params }: PageProps<"/dia/[token]">) {
  return (
    <main className="dp">
      <div id={ID_ADELANTO} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: "" }} />
      <noscript>
        <style>{".dp > :not(noscript) { display: none }"}</style>
        <div className="dp-vacio">
          <h1>Programación quirúrgica</h1>
          <p>Para verla, activa JavaScript en tu navegador y vuelve a abrir el enlace.</p>
        </div>
      </noscript>
      <Suspense fallback={<Esqueleto forma="bloque" className="mt-8 h-64 w-full" />}>
        <Contenido params={params} />
      </Suspense>
    </main>
  );
}

async function Contenido({ params }: { params: Promise<{ token: string }> }) {
  const [{ token }, cabeceras] = await Promise.all([params, headers()]);
  if (esRobotDeVistaPrevia(cabeceras.get("user-agent")))
    return <h1 data-vista-previa="">Programación quirúrgica</h1>;
  // La etiqueta va antes que el guion: al revés, el navegador pediría lo mismo dos veces.
  return (
    <>
      <link
        rel="preload"
        as="fetch"
        href={`${RUTA_ADELANTO}${encodeURIComponent(token)}`}
        crossOrigin="anonymous"
        fetchPriority="high"
      />
      <script dangerouslySetInnerHTML={{ __html: GUION_ADELANTO }} />
      <Vigente token={token} />
    </>
  );
}

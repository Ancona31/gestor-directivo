import type { Metadata } from "next";
import { headers } from "next/headers";
import { Suspense } from "react";
import { Esqueleto, IconoRecuadro } from "@/componentes/ui";
import { ipDelCliente } from "@/lib/servidor/origen";
import { programacionDelEnlace } from "@/lib/servidor/quirofano/programacion-publica";
import { ProgramacionPublica } from "./ProgramacionPublica";
import "./programacion.css";

export const metadata: Metadata = {
  title: "Programación quirúrgica",
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

/**
 * Enlace público de la programación de la colegiada (E4C; especificación §6.7; maqueta
 * quirofano-colegiada.html, `vPub`): sin cuenta ni clave, solo lectura. Antes del cierre no muestra
 * NADA («aún no está autorizada»); apagado, caducado, ajeno o inventado se ven igual («ya no está
 * activo»). Después del cierre: la semana autorizada con botón de copiar en cada dato, para
 * capturar a mano en el sistema institucional.
 *
 * El token es la única llave: el servidor valida su forma y, solo entonces, con la clave de
 * servicio pregunta a la base (privilegiado/enlace-colegiada.ts), que busca por su hash, aplica el
 * freno por origen y devuelve solo lo publicado. Sin caché, sin Referer, fuera de buscadores (las
 * cabeceras las pone el proxy).
 *
 * FRONTERA: la app no llena ni envía nada a PHEDS ni a ningún sistema del IMSS. Solo copiar.
 */
export default function Pagina({ params }: PageProps<"/programacion/[token]">) {
  return (
    <main className="pp mx-auto flex w-full max-w-6xl flex-1 flex-col p-gutter pb-10">
      <Suspense fallback={<Esqueleto forma="bloque" className="mt-8 h-64 w-full" />}>
        <Contenido params={params} />
      </Suspense>
    </main>
  );
}

async function Contenido({ params }: { params: Promise<{ token: string }> }) {
  const [{ token }, cabeceras] = await Promise.all([params, headers()]);
  const datos = await programacionDelEnlace(token, ipDelCliente(cabeceras));
  if (datos.estado === "publicada") return <ProgramacionPublica datos={datos} />;
  const texto =
    datos.estado === "sin_autorizar"
      ? { titulo: "La colegiada de esta semana aún no está autorizada", sub: null }
      : datos.estado === "espera"
        ? { titulo: "Demasiadas consultas", sub: "Espera un minuto y vuelve a abrir el enlace." }
        : {
            titulo: "Este enlace ya no está activo",
            sub: "Pide el enlace nuevo a quien te lo compartió.",
          };
  return (
    <div className="pp-vacio" data-estado-publico={datos.estado}>
      <IconoRecuadro icono="candado" color="gris" className="size-14! rounded-[14px]!" />
      <h1>{texto.titulo}</h1>
      {texto.sub ? <p>{texto.sub}</p> : null}
    </div>
  );
}

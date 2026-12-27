import type { Metadata } from "next";
import { headers } from "next/headers";
import { Suspense } from "react";
import { Esqueleto } from "@/componentes/ui";
import { esRobotDeVistaPrevia } from "@/lib/dominio/quirofano/mesa/enlace-dia";
import { Vigente } from "./Vigente";
import "./programacion.css";

/** Es también la vista previa de los mensajes: ni hospital, ni semana, ni pacientes. */
export const metadata: Metadata = {
  title: "Programación quirúrgica",
  description: "Se abre con el enlace.",
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

/**
 * Enlace público de la programación de la colegiada (E4C; especificación §6.7; maqueta quirofano-colegiada.html,
 * `vPub`), en una dirección que es siempre la misma (1489): sin cuenta ni clave, solo lectura. Enseña las semanas
 * autorizadas que no han terminado, con botón de copiar en cada dato, para capturar a mano en el sistema
 * institucional. Antes del cierre no muestra NADA («aún no está autorizada»); apagado, cambiado, ajeno o inventado
 * se ven igual. Los de una semana, repartidos antes, sirven hasta que termina.
 *
 * Aquí no viene ningún dato: se piden aparte (api/quirofano/programacion) y se quitan cuando el enlace deja de
 * abrir. El token es la única llave: el servidor valida su forma y, solo entonces, con la clave de servicio pregunta
 * a la base (privilegiado/enlace-colegiada.ts), que busca por su hash, aplica el freno por origen y devuelve solo lo
 * publicado. Sin caché, sin Referer, fuera de buscadores y nunca dentro de otra página (las cabeceras las pone el
 * proxy). Al robot de la vista previa se le entrega solo el título.
 *
 * FRONTERA: la app no llena ni envía nada a PHEDS ni a ningún sistema del IMSS. Solo copiar.
 */
export default function Pagina({ params }: PageProps<"/programacion/[token]">) {
  return (
    <main className="pp mx-auto flex w-full max-w-6xl flex-1 flex-col p-gutter pb-10">
      <noscript>
        <style>{".pp > :not(noscript) { display: none }"}</style>
        <div className="pp-vacio">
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
  return <Vigente token={token} />;
}

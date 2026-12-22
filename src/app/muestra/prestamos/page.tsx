import type { Metadata } from "next";
import { Suspense } from "react";
import { Insignia } from "@/componentes/ui";
import { MuestraPrestamos } from "./MuestraPrestamos";

export const metadata: Metadata = {
  title: "Quirófano · Préstamos · Muestra",
  description: "Piezas de préstamo de «Mi servicio» por bloques (solo desarrollo).",
  robots: { index: false, follow: false },
};

/**
 * Muestra de las piezas de préstamo de «Mi servicio» por bloques (S4): la celda, «Prestar este
 * espacio», la ficha del préstamo, la etiqueta de ofrecido y el aviso de la junta. Con datos
 * ficticios en memoria; con `?vivo=1&lunes=AAAA-MM-DD`, sobre la semana real de la sesión (para la
 * prueba de punta a punta mientras el tablero nuevo se arma). Solo existe fuera de producción: el
 * proxy reescribe /muestra… a 404 cuando VERCEL_ENV es "production" (src/lib/demostraciones.ts).
 */
type Busqueda = Promise<{ [k: string]: string | string[] | undefined }>;

export default function Page({ searchParams }: { searchParams: Busqueda }) {
  return (
    <div className="flex min-h-dvh flex-1 flex-col bg-fondo">
      <Suspense fallback={null}>
        <Contenido searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Contenido({ searchParams }: { searchParams: Busqueda }) {
  const sp = await searchParams;
  const lunes =
    typeof sp.lunes === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.lunes) ? sp.lunes : null;
  const vivo = sp.vivo === "1" && !!lunes;
  return (
    <>
      <header className="material-traslucido sticky top-0 z-30 border-b pt-[var(--zona-superior)] border-borde bg-fondo/80 backdrop-blur-xl">
        <div className="flex flex-wrap items-center justify-between gap-2 px-gutter py-3 sm:px-6">
          <h1 className="text-subtitulo text-texto">Mi servicio · Préstamos</h1>
          {vivo ? null : (
            <Insignia tono="amarillo" intensidad="fuerte" icono="atencion">
              DATOS FICTICIOS
            </Insignia>
          )}
        </div>
      </header>
      <main className="flex w-full min-w-0 flex-col gap-4 px-gutter pt-4 pb-16 sm:px-6">
        <MuestraPrestamos vivo={vivo} lunes={lunes} />
      </main>
    </>
  );
}

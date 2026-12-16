import type { Metadata } from "next";
import { Insignia } from "@/componentes/ui";
import { Muestra } from "./Muestra";

export const metadata: Metadata = {
  title: "Quirófano · Mi servicio · Muestra",
  description: "Tablero del servicio de Quirófano con datos ficticios (solo desarrollo).",
  robots: { index: false, follow: false },
};

/**
 * Muestra del tablero del servicio (Q2T) con datos ficticios. Solo existe fuera de producción: el
 * proxy reescribe /muestra… a 404 cuando VERCEL_ENV es "production" (src/lib/demostraciones.ts).
 */
export default function MuestraQuirofano() {
  return (
    <div className="flex min-h-dvh flex-1 flex-col bg-fondo">
      <header className="material-traslucido sticky top-0 z-30 border-b pt-[var(--zona-superior)] border-borde bg-fondo/80 backdrop-blur-xl">
        <div className="flex flex-wrap items-center justify-between gap-2 px-gutter py-3 sm:px-6">
          <h1 className="text-subtitulo text-texto">Quirófano · Mi servicio</h1>
          <Insignia tono="amarillo" intensidad="fuerte" icono="atencion">
            DATOS FICTICIOS
          </Insignia>
        </div>
      </header>
      <main className="flex w-full min-w-0 flex-col gap-4 px-gutter pt-4 pb-16 sm:px-6">
        <Muestra />
      </main>
    </div>
  );
}

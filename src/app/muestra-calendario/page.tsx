import type { Metadata } from "next";

import { ProveedorReloj } from "@/componentes/RelojDelHospital";
import { Insignia } from "@/componentes/ui";

import { INSTANTE_DE_MUESTRA, ZONA_DE_MUESTRA } from "./datos";
import { Demostracion } from "./Demostracion";

export const metadata: Metadata = {
  title: "Muestra del calendario",
  description: "Página de muestra con datos ficticios del calendario y la rejilla de quirófano.",
  robots: { index: false, follow: false },
};

export default function MuestraCalendario() {
  return (
    <div className="flex flex-1 flex-col">
      <header className="material-traslucido sticky top-0 z-10 border-b pt-[var(--zona-superior)] border-borde bg-fondo/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-gutter py-3 sm:px-6">
          <h1 className="text-subtitulo text-texto">Calendario y quirófano</h1>
          <Insignia tono="amarillo" intensidad="fuerte" icono="atencion">
            DATOS FICTICIOS
          </Insignia>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-gutter pt-6 pb-16 sm:px-6">
        <p className="text-nota text-texto-secundario">
          Ningún nombre corresponde a una persona real. Las horas se muestran siempre en hora de
          Mérida.
        </p>
        <ProveedorReloj instante={INSTANTE_DE_MUESTRA} zona={ZONA_DE_MUESTRA}>
          <Demostracion />
        </ProveedorReloj>
      </main>
    </div>
  );
}

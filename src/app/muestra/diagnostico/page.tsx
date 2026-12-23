import type { Metadata } from "next";
import { MarcoApp, Pantalla } from "@/componentes/ui";
import { destinosMuestra, NOMBRE_APP } from "../navegacion";
import { PieLateral } from "../PieLateral";
import { Diagnostico } from "./Diagnostico";

export const metadata: Metadata = {
  title: "Diagnóstico de pantalla",
  robots: { index: false, follow: false },
};

/**
 * Diagnóstico del marco en el aparato real: medidas del viewport, zonas seguras y modo instalado,
 * en vivo, dentro del mismo marco (barra de pestañas real). Sin datos ni sesión; nada enlaza aquí.
 */
export default function PaginaDiagnostico() {
  return (
    <MarcoApp
      ambiente="neutro"
      nombre={NOMBRE_APP}
      destinos={destinosMuestra}
      activo="/muestra"
      pieLateral={<PieLateral />}
    >
      <Pantalla titulo="Diagnóstico" subtitulo="Medidas de esta pantalla, en vivo">
        <Diagnostico />
      </Pantalla>
    </MarcoApp>
  );
}

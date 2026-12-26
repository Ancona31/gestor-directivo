import type { Metadata } from "next";
import { MarcoApp, Pantalla } from "@/componentes/ui";
import { destinosMuestra, NOMBRE_APP } from "../navegacion";
import { PieLateral } from "../PieLateral";
import { Guardados } from "./Guardados";

export const metadata: Metadata = {
  title: "Alguien lo cambió antes · Muestra",
  robots: { index: false },
};

export default function MuestraGuardados() {
  return (
    <MarcoApp
      nombre={NOMBRE_APP}
      destinos={destinosMuestra}
      activo="/muestra"
      pieLateral={<PieLateral />}
    >
      <Pantalla titulo="Paciente de ejemplo" subtitulo="La tarjeta de choque · datos ficticios">
        <Guardados />
      </Pantalla>
    </MarcoApp>
  );
}

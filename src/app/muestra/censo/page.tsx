import type { Metadata } from "next";
import { MarcoEscritorio } from "@/componentes/ui";
import { destinosMuestra, NOMBRE_APP } from "../navegacion";
import { PieLateral } from "../PieLateral";
import { Censo } from "./Censo";

export const metadata: Metadata = {
  title: "Censo de prueba · Muestra · Gestor Directivo",
  robots: { index: false },
};

export default function PaginaCenso() {
  return (
    <MarcoEscritorio
      ambiente="clinico"
      nombre={NOMBRE_APP}
      destinos={destinosMuestra}
      activo="/muestra/censo"
      pieLateral={<PieLateral />}
    >
      <Censo />
    </MarcoEscritorio>
  );
}

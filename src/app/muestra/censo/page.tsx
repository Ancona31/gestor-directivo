import type { Metadata } from "next";
import { MarcoApp } from "@/componentes/ui";
import { destinosMuestra, NOMBRE_APP } from "../navegacion";
import { PieLateral } from "../PieLateral";
import { Censo } from "./Censo";

export const metadata: Metadata = {
  title: "Censo de prueba · Muestra · Gestor Directivo",
  robots: { index: false },
};

export default function PaginaCenso() {
  return (
    <MarcoApp
      nombre={NOMBRE_APP}
      destinos={destinosMuestra}
      activo="/muestra/censo"
      pieLateral={<PieLateral />}
    >
      <Censo />
    </MarcoApp>
  );
}

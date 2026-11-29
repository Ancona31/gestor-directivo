import type { Metadata } from "next";
import { MarcoApp } from "@/componentes/ui";
import { destinosMuestra, NOMBRE_APP } from "../navegacion";
import { PieLateral } from "../PieLateral";
import { Ajustes } from "./Ajustes";

export const metadata: Metadata = {
  title: "Ajustes de prueba · Muestra · Gestor Directivo",
  robots: { index: false },
};

export default function PaginaAjustes() {
  return (
    <MarcoApp
      ambiente="administrativo"
      nombre={NOMBRE_APP}
      destinos={destinosMuestra}
      activo="/muestra/ajustes"
      pieLateral={<PieLateral />}
    >
      <Ajustes />
    </MarcoApp>
  );
}

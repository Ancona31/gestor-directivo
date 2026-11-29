import type { Metadata } from "next";
import { Suspense } from "react";
import { CargandoPantalla, MarcoJefatura } from "../_componentes/MarcoJefatura";
import { leerPlantilla } from "../datos";
import { Plantilla } from "./Plantilla";

export const metadata: Metadata = { title: "Plantilla · Jefatura · Gestor Directivo" };

export default function PaginaPlantilla() {
  return (
    <MarcoJefatura activo="/jefatura/plantilla" denso>
      <Suspense fallback={<CargandoPantalla titulo="Plantilla" />}>
        <Contenido />
      </Suspense>
    </MarcoJefatura>
  );
}

async function Contenido() {
  const { personas, hoy } = await leerPlantilla();
  return <Plantilla personas={personas.filter((p) => p.tipo !== "jefe")} hoy={hoy} />;
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { CargandoPantalla, MarcoJefatura } from "../_componentes/MarcoJefatura";
import { leerPlantilla } from "../datos";
import { Plantilla } from "./Plantilla";

export const metadata: Metadata = { title: "Médicos de base · Jefatura · Gestor Directivo" };

/** Plantilla de médicos de base: matrícula, turno y rol de tratante (residentes aparte, 30 nov). */
export default function PaginaPlantilla() {
  return (
    <MarcoJefatura activo="/jefatura/plantilla" denso>
      <Suspense fallback={<CargandoPantalla titulo="Médicos de base" />}>
        <Contenido />
      </Suspense>
    </MarcoJefatura>
  );
}

async function Contenido() {
  const { personas, hoy } = await leerPlantilla();
  return (
    <Plantilla clase="base" personas={personas.filter((p) => p.tipo === "medico_base")} hoy={hoy} />
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { CargandoPantalla, MarcoJefatura } from "../_componentes/MarcoJefatura";
import { leerGuardias, leerPlantilla } from "../datos";
import { Plantilla } from "../plantilla/Plantilla";

export const metadata: Metadata = { title: "Residentes · Jefatura · Gestor Directivo" };

/** Plantilla de residentes: grado, guardia y rotación; agrupados por guardia. */
export default function PaginaResidentes() {
  return (
    <MarcoJefatura activo="/jefatura/residentes" denso>
      <Suspense fallback={<CargandoPantalla titulo="Residentes" />}>
        <Contenido />
      </Suspense>
    </MarcoJefatura>
  );
}

async function Contenido() {
  const [{ personas, hoy }, { catalogo }] = await Promise.all([leerPlantilla(), leerGuardias(1)]);
  return (
    <Plantilla
      clase="residentes"
      personas={personas.filter((p) => p.tipo === "residente")}
      hoy={hoy}
      guardias={catalogo}
    />
  );
}

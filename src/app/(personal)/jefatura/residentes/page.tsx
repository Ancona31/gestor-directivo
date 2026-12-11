import type { Metadata } from "next";
import { Suspense } from "react";
import { CargandoPantalla, MarcoJefatura } from "../_componentes/MarcoJefatura";
import { fotosDelServicio } from "@/lib/servidor/fotos-perfil";
import { jefeDeLaPeticion, leerGuardias, leerPlantilla } from "../datos";
import { Plantilla } from "../plantilla/Plantilla";

export const metadata: Metadata = { title: "Residentes · Jefatura" };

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
  const [{ personas, hoy }, { catalogo }, { cliente }] = await Promise.all([
    leerPlantilla(),
    leerGuardias(1),
    jefeDeLaPeticion(),
  ]);
  const suyas = personas.filter((p) => p.tipo === "residente");
  // Fotos de perfil en un solo lote (0809); sin foto, iniciales.
  const fotos = await fotosDelServicio(
    cliente,
    suyas.map((p) => p.id),
  );
  return (
    <Plantilla clase="residentes" personas={suyas} hoy={hoy} guardias={catalogo} fotos={fotos} />
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { CargandoPantalla, MarcoJefatura } from "../_componentes/MarcoJefatura";
import { fotosDelServicio } from "@/lib/servidor/fotos-perfil";
import { jefeDeLaPeticion, leerPlantilla } from "../datos";
import { Plantilla } from "./Plantilla";

export const metadata: Metadata = { title: "Médicos de base · Jefatura" };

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
  const [{ personas, hoy }, { cliente }] = await Promise.all([leerPlantilla(), jefeDeLaPeticion()]);
  const suyas = personas.filter((p) => p.tipo === "medico_base");
  // Fotos de perfil en un solo lote (0809); sin foto, iniciales.
  const fotos = await fotosDelServicio(
    cliente,
    suyas.map((p) => p.id),
  );
  return <Plantilla clase="base" personas={suyas} hoy={hoy} fotos={fotos} />;
}

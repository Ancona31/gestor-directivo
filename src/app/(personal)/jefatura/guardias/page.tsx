import type { Metadata } from "next";
import { Suspense } from "react";
import { CargandoPantalla, MarcoJefatura } from "../_componentes/MarcoJefatura";
import { leerGuardias, leerPlantilla } from "../datos";
import { terminoRotacion } from "@/lib/dominio/plantilla";
import { Guardias } from "./Guardias";

export const metadata: Metadata = { title: "Guardias · Jefatura" };

/**
 * Guardias de residentes (0172–0174): catálogo, rotación en orden fijo desde una fecha de
 * arranque, calendario de las próximas 4 semanas (quién cubre cada día y quién falta) y las
 * ausencias de los residentes.
 */
export default function PaginaGuardias() {
  return (
    <MarcoJefatura activo="/jefatura/guardias">
      <Suspense fallback={<CargandoPantalla titulo="Guardias" />}>
        <Contenido />
      </Suspense>
    </MarcoJefatura>
  );
}

async function Contenido() {
  const [guardias, { personas, hoy }] = await Promise.all([leerGuardias(28), leerPlantilla()]);
  const residentes = personas.filter(
    (p) => p.tipo === "residente" && p.activo && !terminoRotacion(p, hoy),
  );
  return <Guardias datos={guardias} residentes={residentes} hoy={hoy} />;
}

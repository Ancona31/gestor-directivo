import type { Metadata } from "next";
import { RUTA_GUARDIAS_RESIDENTES } from "@/lib/navegacion/configuracion";
import { leerGuardias, leerPlantilla } from "../../../../jefatura/datos";
import { terminoRotacion } from "@/lib/dominio/plantilla";
import { Guardias } from "../../../../jefatura/guardias/Guardias";
import { PaginaDelJefe } from "../../../_comun/piezas";

export const metadata: Metadata = { title: "Guardias · Configuración" };

/** Piso › Guardias y rol › Guardias: la misma pantalla de /jefatura/guardias. */
export default function PaginaGuardias() {
  return (
    <PaginaDelJefe activo={RUTA_GUARDIAS_RESIDENTES} titulo="Guardias">
      <Contenido />
    </PaginaDelJefe>
  );
}

async function Contenido() {
  const [guardias, { personas, hoy }] = await Promise.all([leerGuardias(28), leerPlantilla()]);
  const residentes = personas.filter(
    (p) => p.tipo === "residente" && p.activo && !terminoRotacion(p, hoy),
  );
  return <Guardias datos={guardias} residentes={residentes} hoy={hoy} />;
}

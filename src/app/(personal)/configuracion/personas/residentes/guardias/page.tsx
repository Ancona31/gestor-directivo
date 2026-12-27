import type { Metadata } from "next";
import { RUTA_GUARDIAS } from "@/lib/navegacion/configuracion";
import { terminoRotacion } from "@/lib/dominio/plantilla";
import { leerGuardias, leerPlantilla } from "../../../../jefatura/datos";
import { PaginaDelJefe } from "../../../_comun/piezas";
import { Guardias } from "./Guardias";

export const metadata: Metadata = { title: "Guardias y rotación · Configuración" };

/**
 * Personas y acceso › Residentes › Guardias y rotación (pedido 120): quién cubre hoy, los integrantes
 * de cada guardia, el orden en que rotan, las próximas 4 semanas y las ausencias de los residentes.
 * Las direcciones de antes (/jefatura/guardias y la de Piso) llegan aquí (next.config.ts).
 */
export default function PaginaGuardias() {
  return (
    <PaginaDelJefe activo={RUTA_GUARDIAS} titulo="Guardias y rotación">
      <Contenido />
    </PaginaDelJefe>
  );
}

async function Contenido() {
  const [guardias, { personas, hoy, relevo }] = await Promise.all([
    leerGuardias(28),
    leerPlantilla(),
  ]);
  const residentes = personas.filter(
    (p) => p.tipo === "residente" && p.activo && !terminoRotacion(p, hoy),
  );
  return <Guardias datos={guardias} residentes={residentes} hoy={hoy} relevo={relevo} />;
}

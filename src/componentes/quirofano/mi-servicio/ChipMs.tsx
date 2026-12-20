import type { CirugiaMs } from "@/lib/dominio/quirofano/mi-servicio/tipos";

/** El chip de una cirugía (contrato S0; lo construye S1 extendiendo ChipServicio de la mesa). */
export function ChipMs({ cirugia }: { cirugia: CirugiaMs }) {
  return <div data-ms-chip={cirugia.programacionId} data-estado={cirugia.estadoChip} />;
}

import type { TurnoMs as DatosTurnoMs } from "@/lib/dominio/quirofano/mi-servicio/tipos";

/** Un turno de una sala propia con sus espacios (contrato S0; lo construye S1). */
export function TurnoMs({ turno }: { turno: DatosTurnoMs }) {
  return <div data-ms-turno={`${turno.salaId}|${turno.fecha}|${turno.turno}`} />;
}

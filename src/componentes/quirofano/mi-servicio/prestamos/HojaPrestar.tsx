import type { TurnoMs } from "@/lib/dominio/quirofano/mi-servicio/tipos";

/** «Prestar este espacio» / «Prestar el turno completo» (contrato S0; lo construye S4). */
export function HojaPrestar({ turno, espacio }: { turno: TurnoMs; espacio: number }) {
  return <div data-ms-prestado={`${turno.salaId}|${turno.fecha}|${turno.turno}|${espacio}`} />;
}

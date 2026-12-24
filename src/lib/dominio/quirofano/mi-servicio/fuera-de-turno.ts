/**
 * «Fuera de turno» en Mi servicio: la única regla de qué cirugías del servicio no tienen un turno
 * abierto donde pintarse. La usan todas las vistas (computadora, plegable y teléfono) y sus conteos,
 * para que ninguna cirugía quede sin verse.
 */
import type { CirugiaMs, LecturaMiServicio, TurnoMs } from "./tipos";

export const FUERA_DE_TURNO = "Fuera de turno";

/** Las cirugías con lugar en el turno que son del servicio (lo prestado a otro, no). */
export const cirugiasDelTurno = (t: TurnoMs): CirugiaMs[] =>
  t.espacios.flatMap((e) => (e.cirugia && !e.prestamo ? [e.cirugia] : []));

/**
 * Las que la base manda sin turno o sin espacio (`fueraDeTurno`) y las que están en un turno que la
 * sala ya no abre (se cerró después de operarlas). Por fecha y hora; con `fecha`, solo las de ese día.
 */
export function cirugiasFueraDeTurno(l: LecturaMiServicio, fecha?: string): CirugiaMs[] {
  return [...l.fueraDeTurno, ...l.turnos.filter((t) => !t.abierto).flatMap(cirugiasDelTurno)]
    .filter((c) => !fecha || c.fecha === fecha)
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.inicioMin - b.inicioMin);
}

/** Todas las vivas (programadas u operadas) de un día en las salas propias: cada una, una vez. */
export const cirugiasDelDia = (l: LecturaMiServicio, fecha: string): CirugiaMs[] => [
  ...l.turnos.filter((t) => t.abierto && t.fecha === fecha).flatMap(cirugiasDelTurno),
  ...cirugiasFueraDeTurno(l, fecha),
];

/** Las que cuentan: una que aún se está guardando no está programada. */
export const confirmadas = (cs: readonly CirugiaMs[]): CirugiaMs[] =>
  cs.filter((c) => !c.guardando);

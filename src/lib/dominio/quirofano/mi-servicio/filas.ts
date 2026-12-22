/**
 * Las filas de la cadena de un turno de Mi servicio (espejo de `app.mesa_filas_turno`, 1201): las
 * cirugías con espacio, los bloqueos y los préstamos. Un préstamo libre reserva el tiempo de sala de
 * fábrica en su espacio; uno tomado cuenta como la cirugía que lo ocupa.
 */
import type { FilaTurno } from "../mesa/cadena";
import type { TurnoMs } from "./tipos";

export type FilaMs = FilaTurno & {
  /** La programación (sin id: un préstamo libre o un bloqueo, que conservan su espacio). */
  id?: string;
  prestamo?: boolean;
};

export function filasMs(turno: TurnoMs, tiempoSalaMin: number, excluir?: string): FilaMs[] {
  const out: FilaMs[] = [];
  for (const e of turno.espacios) {
    const c = e.cirugia;
    if (c && c.programacionId !== excluir) {
      out.push({
        id: c.programacionId,
        espacio: e.espacio,
        duracionMin: c.duracionMin,
        turnoCompleto: c.turnoCompleto,
        horaFija: c.horaFija,
        inicioMin: c.inicioMin,
        finMin: c.finMin,
        prestamo: !!e.prestamo,
      });
    } else if (!c && e.prestamo && !e.prestamo.tomado) {
      out.push({
        espacio: e.espacio,
        duracionMin: tiempoSalaMin,
        turnoCompleto: e.prestamo.turnoCompleto,
        horaFija: false,
        prestamo: true,
      });
    } else if (!c && e.prestamo?.tomado) {
      const t = e.prestamo.tomado.cirugia;
      const dur = Math.round((Date.parse(t.fin) - Date.parse(t.inicio)) / 60000);
      out.push({
        espacio: e.espacio,
        duracionMin: dur > 0 ? dur : tiempoSalaMin,
        turnoCompleto: e.prestamo.turnoCompleto,
        horaFija: false,
        prestamo: true,
      });
    } else if (!c && e.bloqueo) {
      out.push({
        espacio: e.espacio,
        duracionMin: e.bloqueo.duracionMin,
        turnoCompleto: false,
        horaFija: false,
      });
    }
  }
  return out;
}

/** «sala|fecha|turno|espacio»: la clave de un destino (el turno completo usa el espacio 1). */
export const claveDestino = (
  salaId: string,
  fecha: string,
  turno: string,
  espacio: number,
): string => `${salaId}|${fecha}|${turno}|${espacio}`;

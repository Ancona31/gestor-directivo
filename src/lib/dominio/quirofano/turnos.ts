/**
 * Turnos del quirófano de la unidad (Q1, 0860–0861): validación del horario que edita el jefe y la
 * preparación de sala, lectura de lo que manda la base y ubicación de una hora de reloj en su turno
 * y su día quirúrgico. Lógica pura: sin React, sin red, sin zona horaria ni hora del día.
 *
 * Reutiliza `./tiempo.ts` (ventanas, minutos, día quirúrgico del nocturno) y `./dia.ts` (fechas):
 * aquí solo va lo que faltaba para configurar.
 *
 * Reglas (quirofano-colegiada.md §3 y decisiones del 11-dic):
 * - Tres turnos: matutino, vespertino y nocturno, en ese orden dentro del día y sin encimarse; el
 *   nocturno puede terminar al día siguiente, pero no después de que empiece el matutino.
 * - Sábado y domingo llevan los mismos tres turnos: la «jornada acumulada» no es un turno.
 * - Preparación de sala: 0 a 240 min (45 de fábrica); 0 se admite con aviso.
 *
 * Espejo de `app.fn_guardar_turnos` (0861): mismas reglas y mismos mensajes.
 */

import {
  NOMBRE_TURNO,
  ORDEN_TURNOS,
  PREPARACION_DE_FABRICA,
  textoHorario,
  TURNOS_DE_FABRICA,
  ventanaDeTurno,
  type HorarioTurno,
  type TurnoQuirurgico,
} from "./tiempo";

export { PREPARACION_DE_FABRICA, TURNOS_DE_FABRICA };

/** Un turno tal como lo devuelve `app.configuracion_quirofano()`. */
export interface TurnoBd {
  turno: TurnoQuirurgico;
  inicio: string;
  fin: string;
}

/** Los turnos de la base, en orden; los que falten, de fábrica. */
export function turnosDeLaBase(filas: readonly TurnoBd[] | null | undefined): HorarioTurno[] {
  return ORDEN_TURNOS.map((turno) => {
    const f = filas?.find((x) => x.turno === turno);
    return f
      ? { turno, inicio: f.inicio, fin: f.fin }
      : TURNOS_DE_FABRICA.find((t) => t.turno === turno)!;
  });
}

/** «¿Termina al día siguiente?» (el nocturno de fábrica). */
export function cruzaMedianoche(h: HorarioTurno): boolean {
  return ventanaDeTurno(h).fin > 1440;
}

/** «Matutino · 08:00–14:00», «Nocturno · 20:30 a 07:00 del día siguiente». */
export function textoTurno(h: HorarioTurno): string {
  const horario = cruzaMedianoche(h) ? `${h.inicio} a ${h.fin} del día siguiente` : textoHorario(h);
  return `${NOMBRE_TURNO[h.turno]} · ${horario}`;
}

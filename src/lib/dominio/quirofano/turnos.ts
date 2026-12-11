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

import { esFinDeSemana } from "./dia";
import {
  diaQuirurgico,
  minutoDeHora,
  NOMBRE_TURNO,
  ORDEN_TURNOS,
  PREPARACION_DE_FABRICA,
  textoHorario,
  TURNOS_DE_FABRICA,
  turnoDelMinuto,
  ventanaDeTurno,
  type HorarioTurno,
  type TurnoQuirurgico,
} from "./tiempo";

export { PREPARACION_DE_FABRICA, TURNOS_DE_FABRICA };

/** Tope de la preparación de sala (min), igual que el check de `quirofano_unidad`. */
export const PREPARACION_MAXIMA = 240;

export const AVISO_PREPARACION_CERO = "No se recomienda dejarlo en 0";

const HORA = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const MENSAJES_TURNOS = {
  hora: (hora: string) => `Hora no válida: ${hora || "(vacía)"}`,
  sinDuracion: "Un turno debe terminar después de empezar",
  encimados:
    "Los turnos se enciman: matutino, vespertino y nocturno van en ese orden y sin encimarse",
  faltan: "Faltan turnos: van matutino, vespertino y nocturno",
} as const;

/**
 * ¿Es válido este horario? Devuelve el mensaje en llano del primer problema, o null.
 * Mismo orden de revisión que la base.
 */
export function validarTurnos(turnos: readonly HorarioTurno[]): string | null {
  const porTurno = new Map(turnos.map((t) => [t.turno, t]));
  if (porTurno.size !== 3 || ORDEN_TURNOS.some((t) => !porTurno.has(t)))
    return MENSAJES_TURNOS.faltan;
  for (const t of turnos)
    for (const h of [t.inicio, t.fin]) if (!HORA.test(h)) return MENSAJES_TURNOS.hora(h);
  const [m, v, n] = ORDEN_TURNOS.map((t) => {
    const h = porTurno.get(t)!;
    return { inicio: minutoDeHora(h.inicio), fin: ventanaDeTurno(h).fin, crudo: h };
  });
  for (const x of [m, v, n]) if (x.crudo.inicio === x.crudo.fin) return MENSAJES_TURNOS.sinDuracion;
  if (
    !(m.inicio < v.inicio && v.inicio < n.inicio) ||
    m.fin > v.inicio ||
    v.fin > n.inicio ||
    n.fin > m.inicio + 1440 ||
    m.fin > 1440 ||
    v.fin > 1440
  )
    return MENSAJES_TURNOS.encimados;
  return null;
}

export type RevisionPreparacion =
  { ok: true; aviso: string | null } | { ok: false; mensaje: string };

/** Preparación de sala: entero de 0 a 240; 0 se admite con aviso. */
export function validarPreparacion(minutos: number): RevisionPreparacion {
  if (!Number.isInteger(minutos) || minutos < 0 || minutos > PREPARACION_MAXIMA)
    return { ok: false, mensaje: "La preparación de sala va de 0 a 240 minutos" };
  return { ok: true, aviso: minutos === 0 ? AVISO_PREPARACION_CERO : null };
}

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

/** Lo que se manda a `app.fn_guardar_turnos` (solo los que cambiaron, o todos). */
export function turnosParaGuardar(
  turnos: readonly HorarioTurno[],
  antes?: readonly HorarioTurno[],
): Partial<Record<TurnoQuirurgico, { inicio: string; fin: string }>> {
  const out: Partial<Record<TurnoQuirurgico, { inicio: string; fin: string }>> = {};
  for (const t of turnos) {
    const a = antes?.find((x) => x.turno === t.turno);
    if (!a || a.inicio !== t.inicio || a.fin !== t.fin)
      out[t.turno] = { inicio: t.inicio, fin: t.fin };
  }
  return out;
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

/** Sábado y domingo (jornada acumulada): los mismos tres turnos que entre semana. */
export function esJornadaAcumulada(fecha: string): boolean {
  return esFinDeSemana(fecha);
}

/**
 * Dónde cae una hora de reloj: su día quirúrgico (la de 01:00 del martes es del nocturno del
 * lunes), el minuto dentro de ese día y su turno (null entre turnos: 07:00–08:00 de fábrica).
 */
export function ubicarHora(
  fechaReloj: string,
  horaReloj: string,
  turnos: readonly HorarioTurno[],
): { fecha: string; minuto: number; turno: TurnoQuirurgico | null } {
  const d = diaQuirurgico(fechaReloj, minutoDeHora(horaReloj), turnos);
  return { ...d, turno: turnoDelMinuto(d.minuto, turnos) };
}

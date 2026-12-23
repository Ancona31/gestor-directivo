/**
 * Nombre de la cirugía en toda la app (quirofano-servicio.md §5): día + turno + orden u hora.
 * «3 de diciembre, turno matutino, primera hora» si es la primera y empieza al inicio del turno;
 * si no, «3 de diciembre, turno matutino, segunda cirugía, 11:15». Espejo del `texto` de
 * `app.cirugia_programada_de` (plan técnico §5).
 */

import { fechaDiaMes, fechaLarga } from "./dia";
import { horaDeMinuto, type TurnoQuirurgico } from "./tiempo";

const ORDINALES = [
  "primera",
  "segunda",
  "tercera",
  "cuarta",
  "quinta",
  "sexta",
  "séptima",
  "octava",
  "novena",
  "décima",
];

/** 0 → «primera»; 10 → «11.ª». */
export function ordinalFemenino(indice: number): string {
  return ORDINALES[indice] ?? `${indice + 1}.ª`;
}

export interface DatosNombreCirugia {
  /** Día quirúrgico «AAAA-MM-DD» (la de 01:00 del nocturno es del día anterior). */
  fecha: string;
  /** Turno en que empieza; null si empieza fuera de turno. */
  turno: TurnoQuirurgico | null;
  /** Minuto de inicio dentro de su día quirúrgico. */
  inicioMin: number;
  /** Posición (desde 0) entre las cirugías de su sala y turno, por hora de inicio. */
  orden: number;
  /** Minuto en que empieza el turno. */
  inicioTurnoMin?: number;
  /** Si está en una sala colegiada: su nombre («Sala 5»). */
  salaColegiada?: string;
  /** «jueves 3 de diciembre» en lugar de «3 de diciembre». */
  conDiaSemana?: boolean;
}

export function nombreCirugia(d: DatosNombreCirugia): string {
  const dia = d.conDiaSemana ? fechaLarga(d.fecha) : fechaDiaMes(d.fecha);
  const hora = horaDeMinuto(d.inicioMin);
  if (d.salaColegiada) return `${dia}, ${d.salaColegiada} (colegiada), ${hora}`;
  if (d.turno === null) return `${dia}, fuera de turno, ${hora}`;
  const turno = `turno ${d.turno}`;
  if (d.orden === 0 && d.inicioTurnoMin !== undefined && d.inicioMin === d.inicioTurnoMin)
    return `${dia}, ${turno}, primera hora`;
  return `${dia}, ${turno}, ${ordinalFemenino(d.orden)} cirugía, ${hora}`;
}

/** Posición de una cirugía entre las de su sala, fecha y turno (por hora de inicio). */
export function ordenEnTurno<T extends { id: string; inicioMin: number }>(
  delTurno: readonly T[],
  id: string,
): number {
  return [...delTurno].sort((a, b) => a.inicioMin - b.inicioMin).findIndex((c) => c.id === id);
}

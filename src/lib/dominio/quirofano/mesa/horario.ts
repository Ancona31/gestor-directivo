/**
 * Horario de la mesa (mesa-decisiones §4.1). Espejo de `app.mesa_horarios_de_fabrica`,
 * `app.mesa_jornada`, `app.mesa_horario` (normalizar) y `app.mesa_horario_invalido` (1151).
 */
import type { HorarioMin, HorarioTurno, Jornada, Turno } from "./tipos";

export const TURNOS: readonly Turno[] = ["matutino", "vespertino", "nocturno"];

/** Igual en entre semana y en jornada acumulada. */
export const HORARIO_DE_FABRICA: Record<Turno, HorarioTurno> = {
  matutino: {
    papelInicio: "07:30",
    papelFin: "14:00",
    primera: "08:00",
    fin: "13:30",
    segundo: "10:00",
  },
  vespertino: {
    papelInicio: "14:00",
    papelFin: "20:30",
    primera: "15:00",
    fin: "20:30",
    segundo: "17:00",
  },
  nocturno: {
    papelInicio: "20:30",
    papelFin: "07:00",
    primera: "21:00",
    fin: "07:00",
    segundo: "23:00",
  },
};

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** Minutos de «HH:MM» (null si no es una hora). */
export function minDe(h: string): number | null {
  const m = HHMM.exec(h ?? "");
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** Sábado y domingo: «acumulada»; los festivos NO cambian la jornada. `fecha` «AAAA-MM-DD». */
export function jornadaDe(fecha: string): Jornada {
  const [a, m, d] = fecha.split("-").map(Number);
  const dia = new Date(Date.UTC(a, m - 1, d)).getUTCDay();
  return dia === 0 || dia === 6 ? "acumulada" : "entre_semana";
}

/** Normaliza a minutos del día quirúrgico (F ≤ P y S < P cruzan la medianoche). */
export function aMinutos(h: HorarioTurno): HorarioMin {
  const papel0 = minDe(h.papelInicio) ?? 0;
  let papel1 = minDe(h.papelFin) ?? 0;
  if (papel1 <= papel0) papel1 += 1440;
  const P = minDe(h.primera) ?? 0;
  let F = minDe(h.fin) ?? 0;
  if (F <= P) F += 1440;
  let S = minDe(h.segundo) ?? 0;
  if (S < P) S += 1440;
  return { papel0, papel1, P, F, S, L: F - P };
}

/** null si vale; si no, el porqué (los mismos textos que la base). */
export function validarHorario(h: HorarioTurno): string | null {
  const a0 = minDe(h.papelInicio);
  let a1 = minDe(h.papelFin);
  let p = minDe(h.primera);
  let f = minDe(h.fin);
  let s = minDe(h.segundo);
  if (a0 === null || a1 === null || p === null || f === null || s === null)
    return "Faltan horas del turno";
  if (a0 === a1) return "El horario en papel no puede empezar y terminar a la misma hora";
  if (a1 < a0) a1 += 1440;
  if (p < a0) p += 1440;
  if (p >= a1) return "La primera cirugía debe quedar dentro del horario en papel";
  if (f <= p) f += 1440;
  if (s < p) s += 1440;
  if (!(p < s && s < f))
    return "El «2.º no antes de» va después de la primera cirugía y antes del fin aprovechable";
  if (f - p < 30) return "El turno debe aprovecharse al menos 30 minutos";
  return null;
}

const ROTULO: Record<Jornada, Record<Turno, string>> = {
  entre_semana: { matutino: "Matutino", vespertino: "Vespertino", nocturno: "Nocturno" },
  acumulada: { matutino: "Mañana", vespertino: "Tarde", nocturno: "Noche" },
};
const ABREV: Record<Jornada, Record<Turno, string>> = {
  entre_semana: { matutino: "TM", vespertino: "TV", nocturno: "TN" },
  acumulada: { matutino: "Mañana", vespertino: "Tarde", nocturno: "Noche" },
};

export const rotuloTurno = (t: Turno, j: Jornada): string => ROTULO[j][t];
export const abrevTurno = (t: Turno, j: Jornada): string => ABREV[j][t];

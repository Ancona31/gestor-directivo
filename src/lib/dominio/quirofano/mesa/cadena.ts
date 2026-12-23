/**
 * La cadena de horas de un turno (mesa-decisiones §4.2). Espejo de `app.mesa_horas` (1151).
 *
 *   t = P; para e = 1 .. max(N, mayor espacio ocupado):
 *     hueco: si e == 1, t = max(t, S) (el 2.º no antes de); no consume tiempo.
 *     hora fija («Mi servicio»): [inicio, fin]; t = fin.
 *     si no: [t, t + dur]; t += dur.
 *   Turno completo: [P, P + dur].
 * Se muestra con minuto 59: 08:00–09:59.
 */
import type { HorarioMin } from "./tipos";

export type FilaTurno = {
  espacio: number;
  duracionMin: number;
  turnoCompleto: boolean;
  horaFija: boolean;
  inicioMin?: number;
  finMin?: number;
};

export type Intervalo = { inicio: number; fin: number };

export function horasDelTurno(
  h: HorarioMin,
  filas: FilaTurno[],
  n: number,
): Map<number, Intervalo> {
  const out = new Map<number, Intervalo>();
  let t = h.P;
  const fija = (f: FilaTurno) => f.horaFija && f.inicioMin !== undefined && f.finMin !== undefined;
  if (filas.some((f) => f.turnoCompleto)) {
    const orden = [...filas].sort(
      (a, b) => Number(b.turnoCompleto) - Number(a.turnoCompleto) || a.espacio - b.espacio,
    );
    for (const f of orden) {
      if (fija(f)) {
        out.set(f.espacio, { inicio: f.inicioMin!, fin: f.finMin! });
        t = Math.max(t, f.finMin!);
      } else {
        out.set(f.espacio, { inicio: t, fin: t + f.duracionMin });
        t += f.duracionMin;
      }
    }
    return out;
  }
  const max = filas.reduce((m, f) => Math.max(m, f.espacio), 0);
  for (let e = 1; e <= Math.max(n, max); e++) {
    const f = filas.find((x) => x.espacio === e);
    if (!f) {
      if (e === 1) t = Math.max(t, h.S);
      continue;
    }
    if (fija(f)) {
      out.set(e, { inicio: f.inicioMin!, fin: f.finMin! });
      t = f.finMin!;
    } else {
      out.set(e, { inicio: t, fin: t + f.duracionMin });
      t += f.duracionMin;
    }
  }
  return out;
}

/** Donde quedaría la siguiente (el tiempo de la cadena después del último espacio). */
export function siguienteInicio(h: HorarioMin, filas: FilaTurno[], n: number): number {
  const horas = horasDelTurno(h, filas, n);
  let t = h.P;
  const max = filas.reduce((m, f) => Math.max(m, f.espacio), 0);
  for (let e = 1; e <= Math.max(n, max); e++) {
    const x = horas.get(e);
    if (x) t = x.fin;
    else if (e === 1) t = Math.max(t, h.S);
  }
  return t;
}

/** El fin de lo puesto en el turno (P si no hay nada). */
export function finCadena(h: HorarioMin, filas: FilaTurno[], n: number): number {
  let fin = h.P;
  for (const x of horasDelTurno(h, filas, n).values()) fin = Math.max(fin, x.fin);
  return fin;
}

/** «HH:MM» de un minuto del día quirúrgico (≥ 1440: del día siguiente). */
export function hhmm(min: number): string {
  const m = ((min % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** «08:00–09:59» (minuto 59: el fin se muestra un minuto antes). */
export function textoHoras(inicio: number, fin: number): string {
  return `${hhmm(inicio)}–${hhmm(fin - 1)}`;
}

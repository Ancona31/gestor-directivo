/**
 * La regla de la suma (mesa-decisiones §4.3). Espejo de `app.mesa_revisar_destino` (1152).
 *   cabe = fin de la cadena con la nueva ≤ F;   quedan = max(0, L − Σ dur de lo vivo).
 * Jefe: si no cabe, no se pone. Moderador: confirma «Terminaría a las HH:MM» y queda forzada.
 */
import { finCadena, hhmm, type FilaTurno } from "./cadena";
import type { HorarioMin } from "./tipos";

export type Nueva = { espacio: number } | { completo: true };

export function conNueva(filas: FilaTurno[], nueva: Nueva, duracionMin: number): FilaTurno[] {
  const completo = "completo" in nueva;
  return [
    ...filas,
    {
      espacio: completo ? 1 : nueva.espacio,
      duracionMin,
      turnoCompleto: completo,
      horaFija: false,
    },
  ];
}

export function cabe(
  h: HorarioMin,
  filas: FilaTurno[],
  n: number,
  nueva: Nueva,
  duracionMin: number,
): { cabe: boolean; terminaMin: number } {
  const terminaMin = finCadena(h, conNueva(filas, nueva, duracionMin), n);
  return { cabe: terminaMin <= h.F, terminaMin };
}

export function quedanMin(h: HorarioMin, filas: FilaTurno[]): number {
  return Math.max(0, h.L - filas.reduce((s, f) => s + f.duracionMin, 0));
}

/** «2 h 30» · «3 h» · «45 min». */
export function textoQuedan(min: number): string {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r} min`;
  return r === 0 ? `${h} h` : `${h} h ${String(r).padStart(2, "0")}`;
}

/** El mensaje de la base para el jefe (no cabe) y para el moderador (confirmar). */
export function textoNoCabe(h: HorarioMin, terminaMin: number): string {
  return `No cabe: terminaría a las ${hhmm(terminaMin - 1)} y el turno se aprovecha hasta las ${hhmm(h.F)}`;
}
export function textoConfirmarForzar(terminaMin: number): string {
  return `Terminaría a las ${hhmm(terminaMin - 1)}`;
}

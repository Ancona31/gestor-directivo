/**
 * El espacio extra (mesa-decisiones §4.4). Espejo de `app.mesa_horas` (extra_libre).
 * Aparece solo si los N espacios base están llenos (sin turno completo) y sobra ESTRICTAMENTE más
 * del umbral: es el siguiente al mayor ocupado. Al llenarse se vuelve a calcular.
 */
import type { FilaTurno } from "./cadena";
import { quedanMin } from "./suma";
import type { HorarioMin } from "./tipos";

export function espacioExtra(
  h: HorarioMin,
  filas: FilaTurno[],
  n: number,
  umbralMin: number,
): number | null {
  if (filas.some((f) => f.turnoCompleto)) return null;
  for (let e = 1; e <= n; e++) if (!filas.some((f) => f.espacio === e)) return null;
  const max = filas.reduce((m, f) => Math.max(m, f.espacio), 0);
  if (max >= 24) return null;
  const sobra = h.L - filas.reduce((s, f) => s + f.duracionMin, 0);
  return sobra > umbralMin ? max + 1 : null;
}

/** Lo que sobra del turno (igual que «quedan»). */
export const sobraMin = (h: HorarioMin, filas: FilaTurno[]): number => quedanMin(h, filas);

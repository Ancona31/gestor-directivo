/**
 * Días hábiles (lunes a viernes sin festivos de la unidad) y el semáforo de espera de la consulta
 * externa (quirofano-servicio.md §3: «semáforo al acercarse a 20 días hábiles»). Espejo de
 * `app.dias_habiles_entre(p_desde, p_hasta)` (plan técnico §7.2).
 */

import { esFinDeSemana, sumarDias } from "./dia";

/** Umbral de fábrica (configurable por servicio: `espera_semaforo_dias_habiles`). */
export const ESPERA_DIAS_HABILES_DE_FABRICA = 20;

export function esDiaHabil(
  fecha: string,
  festivos: ReadonlySet<string> | ReadonlyMap<string, unknown>,
): boolean {
  return !esFinDeSemana(fecha) && !festivos.has(fecha);
}

/**
 * Días hábiles transcurridos de `desde` a `hasta`: cuenta los días hábiles posteriores a `desde`
 * hasta `hasta` inclusive (el día en que el médico la manda no cuenta; si la manda el viernes, el
 * lunes ya lleva 1). 0 si `hasta` no es posterior.
 */
export function diasHabilesEntre(
  desde: string,
  hasta: string,
  festivos: ReadonlySet<string> | ReadonlyMap<string, unknown> = new Set(),
): number {
  let n = 0;
  for (let k = sumarDias(desde, 1); k <= hasta; k = sumarDias(k, 1))
    if (esDiaHabil(k, festivos)) n++;
  return n;
}

/** La fecha en que se cumplen `n` días hábiles contados desde `desde` (fecha límite de oportunidad). */
export function sumarDiasHabiles(
  desde: string,
  n: number,
  festivos: ReadonlySet<string> | ReadonlyMap<string, unknown> = new Set(),
): string {
  let k = desde;
  let c = 0;
  while (c < n) {
    k = sumarDias(k, 1);
    if (esDiaHabil(k, festivos)) c++;
  }
  return k;
}

export type ColorSemaforo = "verde" | "naranja" | "rojo";

/**
 * Semáforo de la espera (maqueta aprobada): rojo a 2 días hábiles del umbral o más; naranja desde
 * el 60 % del umbral; verde antes. Con 20: verde 0–11, naranja 12–17, rojo 18 en adelante.
 */
export function semaforoEspera(
  diasHabiles: number,
  umbral: number = ESPERA_DIAS_HABILES_DE_FABRICA,
): ColorSemaforo {
  if (diasHabiles >= umbral - 2) return "rojo";
  if (diasHabiles >= Math.round(umbral * 0.6)) return "naranja";
  return "verde";
}

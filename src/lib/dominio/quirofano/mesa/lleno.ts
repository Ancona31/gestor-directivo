/**
 * Turno lleno: una sola regla para Mi servicio y la colegiada. Espejo de `app.mesa_horas` (1234:
 * «lleno» y «libres»); la que manda es la de la base.
 *   lleno: marcado «Turno completo», o una sola cirugía que llena todo el tiempo aprovechable (≥ L).
 *          Se calcula: al acortar la duración deja de contar; lo marcado a mano, no.
 *   hay lugar: el turno abre, no está lleno y le quedan minutos. Sin eso no hay «+» ni libres.
 */
import type { FilaTurno } from "./cadena";
import type { HorarioMin } from "./tipos";

type Fila = FilaTurno & { bloqueo?: unknown; prestamo?: boolean };

export function turnoLleno(h: HorarioMin, filas: readonly Fila[]): boolean {
  if (filas.some((f) => f.turnoCompleto)) return true;
  const [f] = filas;
  return filas.length === 1 && !f.bloqueo && !f.prestamo && f.duracionMin >= h.L;
}

/** ¿Se puede ofrecer algún lugar del turno? (`turnoCompleto` del turno ya trae la regla de arriba). */
export const hayLugar = (t: {
  abierto: boolean;
  turnoCompleto: boolean;
  quedanMin: number;
}): boolean => t.abierto && !t.turnoCompleto && t.quedanMin > 0;

/**
 * Los espacios que se pintan: todos si hay lugar; si no, solo los que tienen algo (así nunca queda un
 * «+» sin tiempo). Lo prestado y libre sigue: su tiempo ya está reservado para quien lo tome.
 */
export function espaciosALaVista<
  E extends { cirugia?: unknown; bloqueo?: unknown; prestamo?: unknown },
>(t: { abierto: boolean; turnoCompleto: boolean; quedanMin: number; espacios: E[] }): E[] {
  return hayLugar(t) ? t.espacios : t.espacios.filter((e) => e.cirugia || e.bloqueo || e.prestamo);
}

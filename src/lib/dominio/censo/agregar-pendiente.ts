/**
 * Lo que decide «Agregar pendiente» en su diseño de lista de ajustes (z1, Ángel 5-dic;
 * docs/especificacion/agregar-pendiente.md). Puro.
 *
 *  - Los rápidos que se ofrecen: los 8 de `PENDIENTES_RAPIDOS`, sin los que ya están abiertos (la
 *    interconsulta nunca se esconde: se pide a varios servicios) y, con «Se repite», solo los que
 *    admite la serie.
 *  - La Hb posquirúrgica a mano: ya no es rápido; se ofrece dentro de «¿Qué es?» → Laboratorio,
 *    con las mismas reglas que tenía de rápido.
 *  - La lista de «Para»: primero la guardia de ahora; los demás tras «Otros residentes · N».
 */
import { PENDIENTES_RAPIDOS } from "./etiquetas";
import type { TipoPendiente } from "./tipos";

/** Lo que la serie nueva deja pedir («Se repite»): encendida y qué tipos admite. */
export interface SerieParaRapidos {
  activa: boolean;
  admite: (t: TipoPendiente) => boolean;
}

export function rapidosDisponibles(
  abiertos: readonly { tipo: TipoPendiente }[],
  serie: SerieParaRapidos,
): TipoPendiente[] {
  return PENDIENTES_RAPIDOS.filter(
    (t) =>
      (t === "interconsulta" || !abiertos.some((x) => x.tipo === t)) &&
      (!serie.activa || serie.admite(t)),
  );
}

/** ¿Se ofrece «Hb posquirúrgica» dentro de Laboratorio? Las mismas reglas que tenía de rápido. */
export function hbManualDisponible(
  abiertos: readonly { tipo: TipoPendiente }[],
  serie: SerieParaRapidos,
): boolean {
  return (
    !abiertos.some((x) => x.tipo === "hb_posquirurgica") &&
    (!serie.activa || serie.admite("hb_posquirurgica"))
  );
}

/** Sin guardia configurada, la lista corta son los primeros seis (como antes). */
export const RESIDENTES_SIN_GUARDIA = 6;

/**
 * Los residentes que se ven al abrir «Para»: la guardia de ahora (o, sin guardia, los primeros
 * seis); con `todos`, o si el elegido no está en la lista corta, todos, la guardia primero.
 * `otros`: cuántos quedan tras «Otros residentes · N».
 */
export function residentesDeLaLista<R extends { id: string; deGuardia: boolean }>(
  residentes: readonly R[],
  para: string | null,
  todos: boolean,
): { visibles: R[]; otros: number } {
  const deGuardia = residentes.filter((r) => r.deGuardia);
  const corta = deGuardia.length ? deGuardia : residentes.slice(0, RESIDENTES_SIN_GUARDIA);
  const elegido = residentes.find((r) => r.id === para) ?? null;
  const visibles =
    todos || (elegido && !corta.includes(elegido))
      ? [...deGuardia, ...residentes.filter((r) => !r.deGuardia)]
      : corta;
  return { visibles, otros: residentes.length - visibles.length };
}

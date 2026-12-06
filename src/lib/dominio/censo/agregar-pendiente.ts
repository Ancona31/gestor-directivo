/**
 * Lo que decide «Agregar pendiente» (z1, lista de ajustes; n1, un solo camino: Ángel 6-dic;
 * docs/especificacion/agregar-pendiente.md). Puro.
 *
 *  - Ya no hay rápidos: se escribe el pendiente y se elige su «Tipo» de la lista completa
 *    (`CATEGORIAS_ESCRITAS`). Cada tipo se ofrece siempre; si no se puede pedir, se ve apagado con
 *    el porqué (`porQueNoSePide`): ya hay uno abierto de los que solo admiten uno (Hb posquirúrgica,
 *    Transfundir, Curación, Material de osteosíntesis, Donadores: las mismas reglas que tenían de
 *    rápidos) o, con «Se repite», la serie no lo admite.
 *  - La lista de «Para»: primero la guardia de ahora; los demás tras «Otros residentes · N».
 */
import { CATEGORIAS_ESCRITAS, TIPOS_POR_TEXTO, type CategoriaEscrita } from "./pedido";
import type { TipoPendiente } from "./tipos";

/** Lo que la serie nueva deja pedir («Se repite»): encendida y qué tipos admite. */
export interface SerieParaTipos {
  activa: boolean;
  /** Con «Foto en cada vuelta» encendida (para decir por qué un tipo no va). */
  exigeFoto?: boolean;
  admite: (t: TipoPendiente) => boolean;
}

/** Por qué un tipo de la lista no se puede pedir ahora; null si sí. */
export function porQueNoSePide(
  categoria: CategoriaEscrita,
  abiertos: readonly { tipo: TipoPendiente }[],
  serie: SerieParaTipos,
): string | null {
  const c = CATEGORIAS_ESCRITAS.find((x) => x.valor === categoria);
  if (!c) return "No existe";
  if (!TIPOS_POR_TEXTO.includes(c.tipo) && abiertos.some((x) => x.tipo === c.tipo))
    return "Ya hay uno abierto";
  if (serie.activa && !serie.admite(c.tipo))
    return serie.exigeFoto ? "No pide foto en cada vuelta" : "No se repite";
  return null;
}

/** La lista de «Tipo» con lo que no se puede pedir ahora y por qué. */
export function tiposDeLaLista(
  abiertos: readonly { tipo: TipoPendiente }[],
  serie: SerieParaTipos,
): { valor: CategoriaEscrita; titulo: string; tipo: TipoPendiente; noVa: string | null }[] {
  return CATEGORIAS_ESCRITAS.map((c) => ({
    valor: c.valor,
    titulo: c.titulo,
    tipo: c.tipo,
    noVa: porQueNoSePide(c.valor, abiertos, serie),
  }));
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

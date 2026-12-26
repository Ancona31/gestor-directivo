/**
 * Lo que decide «Agregar pendiente» (z1, lista de ajustes; n1, un solo camino: Ángel 6-dic;
 * docs/especificacion/agregar-pendiente.md). Puro.
 *
 *  - Ya no hay rápidos: se escribe el pendiente y se elige su «Tipo» de la lista completa
 *    (`CATEGORIAS_ESCRITAS`). Cada tipo se ofrece siempre; si no se puede pedir, se ve apagado con
 *    el porqué (`porQueNoSePide`): con «Se repite», la serie no lo admite.
 *  - La Hb posquirúrgica solo en un operado (0640): sin cirugía realizada ni ingreso posquirúrgico,
 *    apagada con «No está operado» (la base tampoco la deja nacer).
 *  - Varios abiertos del mismo tipo para el mismo paciente valen (q1, Ángel 6-dic: «tiene que haber
 *    varios… ese más bien es un defecto»): una segunda curación o transfusión no se apaga.
 *  - La lista de «Para»: primero la guardia de ahora; los demás tras «Otros residentes · N».
 */
import { CATEGORIAS_ESCRITAS, type CategoriaEscrita } from "./pedido";
import { puedeExigirFoto } from "../pendientes-recurrentes";
import type { TipoPendiente } from "./tipos";

/** Por qué la Hb posquirúrgica no se pide (0640; la base dice lo mismo con el código no_operado). */
export const NO_OPERADO = "No está operado";

/** Lo que la serie nueva deja pedir («Se repite»): encendida y qué tipos admite. */
export interface SerieParaTipos {
  activa: boolean;
  admite: (t: TipoPendiente) => boolean;
  /** «Con foto» encendido, sin repetirse (1395). */
  conFoto?: boolean;
}

/**
 * Por qué un tipo de la lista no se puede pedir ahora; null si sí. Lo que ya tiene abierto el
 * paciente no cuenta (q1): puede llevar varios del mismo tipo, cada uno con su texto.
 */
export function porQueNoSePide(
  categoria: CategoriaEscrita,
  serie: SerieParaTipos,
  /** El paciente: `operado` falso apaga la Hb posquirúrgica. Sin saberlo, no se apaga. */
  paciente?: { operado?: boolean } | null,
): string | null {
  const c = CATEGORIAS_ESCRITAS.find((x) => x.valor === categoria);
  if (!c) return "No existe";
  if (c.tipo === "hb_posquirurgica" && paciente?.operado === false) return NO_OPERADO;
  if (serie.activa && !serie.admite(c.tipo)) return "No se repite";
  if (!serie.activa && serie.conFoto && !puedeExigirFoto(c.tipo)) return "No lleva foto";
  return null;
}

/** La lista de «Tipo» con lo que no se puede pedir ahora y por qué. */
export function tiposDeLaLista(
  serie: SerieParaTipos,
  paciente?: { operado?: boolean } | null,
): { valor: CategoriaEscrita; titulo: string; tipo: TipoPendiente; noVa: string | null }[] {
  return CATEGORIAS_ESCRITAS.map((c) => ({
    valor: c.valor,
    titulo: c.titulo,
    tipo: c.tipo,
    noVa: porQueNoSePide(c.valor, serie, paciente),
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

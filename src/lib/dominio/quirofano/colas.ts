/**
 * Colas «Por programar» (quirofano-servicio.md §3; Ángel, 9 y 10-dic): orden sugerido, órdenes que
 * elige el jefe, acomodo a mano y filtros RT/EG. Lógica pura: la espera en días hábiles y los días
 * de incapacidad se calculan con `hoy` y los festivos que pasa quien llama.
 *
 * - Piso, sugerido: cadera con reloj (más horas primero) → mayor estancia → niños (< 15) y adultos
 *   mayores (≥ 65). Otro orden: días de estancia, de más a menos o al revés.
 * - Externa, sugerido: riesgo de trabajo y prolongadas → enfermedad general → sin incapacidad;
 *   dentro, prioritarios primero y luego más espera. Otros órdenes: días de incapacidad (sin
 *   incapacidad siempre al final) y tiempo esperando fecha, cada uno en los dos sentidos.
 * - Filtros de externa: RT y EG; sin ninguno marcado se ven todos (no hay «Todos», «Prolongadas»
 *   ni «Sin incapacidad»).
 */

import { diasHabilesEntre } from "./dias-habiles";
import {
  diasDeIncapacidad,
  grupoIncapacidad,
  PROLONGADA_DIAS_DE_FABRICA,
  type Incapacidad,
  type TipoIncapacidad,
} from "./incapacidad";

export interface EnColaPiso {
  id: string;
  diasEstancia: number;
  edad: number;
  /** Horas del reloj de cadera, si aplica. */
  relojCaderaHoras?: number | null;
}

export interface EnColaExterna {
  id: string;
  incapacidad?: Incapacidad | null;
  prioritaria: boolean;
  /** Día en que el médico la mandó («AAAA-MM-DD»). */
  enviadaEl: string;
}

/** 1: de más a menos · −1: de menos a más. */
export type Sentido = 1 | -1;

export type OrdenPiso = { modo: "sugerido" } | { modo: "estancia"; sentido: Sentido };
export type OrdenExterna =
  | { modo: "sugerido" }
  | { modo: "incapacidad"; sentido: Sentido }
  | { modo: "espera"; sentido: Sentido };

export interface ContextoCola {
  hoy: string;
  festivos?: ReadonlySet<string> | ReadonlyMap<string, unknown>;
  prolongadaDias?: number;
}

export const esVulnerable = (edad: number) => edad < 15 || edad >= 65;

export function compararPisoSugerido(a: EnColaPiso, b: EnColaPiso): number {
  const ca = a.relojCaderaHoras ? 1 : 0;
  const cb = b.relojCaderaHoras ? 1 : 0;
  return (
    cb - ca ||
    (b.relojCaderaHoras ?? 0) - (a.relojCaderaHoras ?? 0) ||
    b.diasEstancia - a.diasEstancia ||
    Number(esVulnerable(b.edad)) - Number(esVulnerable(a.edad)) ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );
}

/** Días hábiles esperando fecha desde que el médico la mandó (el contador corre sin fecha). */
export function esperaDiasHabiles(p: EnColaExterna, ctx: ContextoCola): number {
  return diasHabilesEntre(p.enviadaEl, ctx.hoy, ctx.festivos);
}

const RANGO_GRUPO = { prolongada: 0, RT: 0, EG: 1, sin: 2 } as const;

export function compararExternaSugerido(ctx: ContextoCola) {
  const umbral = ctx.prolongadaDias ?? PROLONGADA_DIAS_DE_FABRICA;
  return (a: EnColaExterna, b: EnColaExterna): number =>
    RANGO_GRUPO[grupoIncapacidad(a.incapacidad, ctx.hoy, umbral)] -
      RANGO_GRUPO[grupoIncapacidad(b.incapacidad, ctx.hoy, umbral)] ||
    Number(b.prioritaria) - Number(a.prioritaria) ||
    esperaDiasHabiles(b, ctx) - esperaDiasHabiles(a, ctx) ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

export function ordenarPiso<T extends EnColaPiso>(lista: readonly T[], orden: OrdenPiso): T[] {
  const l = [...lista];
  if (orden.modo === "sugerido") return l.sort(compararPisoSugerido);
  return l.sort(
    (a, b) => orden.sentido * (b.diasEstancia - a.diasEstancia) || compararPisoSugerido(a, b),
  );
}

export function ordenarExterna<T extends EnColaExterna>(
  lista: readonly T[],
  orden: OrdenExterna,
  ctx: ContextoCola,
): T[] {
  const sug = compararExternaSugerido(ctx);
  const l = [...lista];
  if (orden.modo === "sugerido") return l.sort(sug);
  if (orden.modo === "incapacidad")
    return l.sort(
      (a, b) =>
        Number(!a.incapacidad) - Number(!b.incapacidad) ||
        orden.sentido *
          ((b.incapacidad ? diasDeIncapacidad(b.incapacidad, ctx.hoy) : 0) -
            (a.incapacidad ? diasDeIncapacidad(a.incapacidad, ctx.hoy) : 0)) ||
        sug(a, b),
    );
  return l.sort(
    (a, b) =>
      orden.sentido * (esperaDiasHabiles(b, ctx) - esperaDiasHabiles(a, ctx)) || sug(a, b),
  );
}

/**
 * Acomodo a mano (`cola_orden`): primero los de `ids` en ese orden; los que no tienen lugar (recién
 * llegados) van después, en el orden que traían. Ids que ya no están en la cola se ignoran.
 */
export function aplicarAcomodo<T extends { id: string }>(
  lista: readonly T[],
  ids: readonly string[],
): T[] {
  const porId = new Map(lista.map((x) => [x.id, x]));
  const vistos = new Set<string>();
  const out: T[] = [];
  for (const id of ids) {
    const x = porId.get(id);
    if (x && !vistos.has(id)) {
      out.push(x);
      vistos.add(id);
    }
  }
  for (const x of lista) if (!vistos.has(x.id)) out.push(x);
  return out;
}

/** Mueve un elemento antes (o después) de otro: el nuevo acomodo a mano, como lista de ids. */
export function reacomodar(
  ids: readonly string[],
  id: string,
  referencia: string,
  despues = false,
): string[] {
  if (id === referencia) return [...ids];
  const sin = ids.filter((x) => x !== id);
  const i = sin.indexOf(referencia);
  if (i < 0) return [...ids];
  sin.splice(despues ? i + 1 : i, 0, id);
  return sin;
}

/** Filtro RT/EG: sin ninguno marcado pasan todos; con alguno, solo esa incapacidad. */
export function filtrarIncapacidad<T extends EnColaExterna>(
  lista: readonly T[],
  filtro: Readonly<Record<TipoIncapacidad, boolean>>,
): T[] {
  if (!filtro.RT && !filtro.EG) return [...lista];
  return lista.filter((p) => !!p.incapacidad && filtro[p.incapacidad.tipo]);
}

export type TramoEstancia = "mas_de_7" | "4_a_7" | "1_a_3";

export const NOMBRE_TRAMO_ESTANCIA: Record<TramoEstancia, string> = {
  mas_de_7: "Más de 7 días",
  "4_a_7": "4 a 7 días",
  "1_a_3": "1 a 3 días",
};

/** Agrupación de piso por días de estancia (Ángel, 10-dic: «únicamente por días de estancia»). */
export function tramoEstancia(dias: number): TramoEstancia {
  return dias > 7 ? "mas_de_7" : dias >= 4 ? "4_a_7" : "1_a_3";
}

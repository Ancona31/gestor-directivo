/**
 * La tarjeta flotante del paciente (Ángel, 18 dic; maqueta aprobada «Tarjeta · propuesta B»): las
 * reglas puras que la pantalla usa.
 *
 *  - Pasar de paciente sin salir: la lista de donde se abrió (censo, pase, resumen) y en qué lugar
 *    va el paciente abierto.
 *  - Las placas (la lesión contra el resultado posquirúrgico o el control, AP con AP y lateral con
 *    lateral, «Foto 1 / Foto 2» sin vista): en `censo/estudios-de-imagen.ts`, la misma fuente que
 *    el ingreso y el cierre de Quirófano.
 *  - La retícula pareja: cada bloque, en orden, a la columna más baja.
 * Sin pantalla, sin reloj, sin almacenamiento.
 */

// ─── Pasar de paciente ──────────────────────────────────────────────────────

export interface PosicionEnLista {
  /** 0 = el primero. */
  indice: number;
  total: number;
  anterior: string | null;
  siguiente: string | null;
}

/**
 * La lista para pasar de paciente: la de la pantalla, sin repetidos y en su orden. Si el paciente
 * abierto ya no está en ella (otro filtro, recién egresado), va al principio: nunca se queda fuera
 * de su propia lista.
 */
export function listaDeNavegacion(ids: readonly string[], actual: string | null): string[] {
  const vistos = new Set<string>();
  const lista: string[] = [];
  for (const id of ids) {
    if (vistos.has(id)) continue;
    vistos.add(id);
    lista.push(id);
  }
  if (actual && !vistos.has(actual)) lista.unshift(actual);
  return lista;
}

/** Dónde va el paciente abierto y quiénes son sus vecinos (sin dar la vuelta en los extremos). */
export function posicionEnLista(ids: readonly string[], actual: string): PosicionEnLista {
  const indice = Math.max(0, ids.indexOf(actual));
  return {
    indice,
    total: ids.length,
    anterior: indice > 0 ? ids[indice - 1] : null,
    siguiente: indice < ids.length - 1 ? ids[indice + 1] : null,
  };
}

// ─── Las placas ─────────────────────────────────────────────────────────────
// Las reglas de las fotos de estudio (vista, momento, parejas, la proyección que falta) viven en
// censo/estudios-de-imagen.ts: una sola fuente para la tarjeta, el ingreso y el cierre.

/** Cómo se comparan: deslizador antes/después, lado a lado o alternar (maqueta). */
export type ModoComparar = "deslizador" | "lado" | "alternar";

// ─── La retícula pareja ─────────────────────────────────────────────────────

/** Columnas según el ancho de la retícula (maqueta: 3 desde 900 px, 2 desde 540). */
export function columnasPara(ancho: number): number {
  if (ancho >= 900) return 3;
  if (ancho >= 540) return 2;
  return 1;
}

export interface LugarEnReticula {
  columna: number;
  /** Distancia desde arriba (px). */
  arriba: number;
}

/**
 * Cada bloque, en su orden, a la columna más baja (la de más a la izquierda si empatan): sin
 * huecos y sin desordenar la lectura. Devuelve el lugar de cada uno y el alto total.
 */
export function repartirEnColumnas(
  alturas: readonly number[],
  columnas: number,
  hueco: number,
): { lugares: LugarEnReticula[]; alto: number } {
  const n = Math.max(1, Math.floor(columnas));
  const fondo = Array.from({ length: n }, () => 0);
  const ocupada = Array.from({ length: n }, () => false);
  const lugares = alturas.map((h) => {
    let c = 0;
    for (let i = 1; i < n; i++) if (fondo[i] < fondo[c] - 0.5) c = i;
    const arriba = ocupada[c] ? fondo[c] + hueco : 0;
    fondo[c] = arriba + Math.max(0, h);
    ocupada[c] = true;
    return { columna: c, arriba };
  });
  return { lugares, alto: Math.max(0, ...fondo) };
}

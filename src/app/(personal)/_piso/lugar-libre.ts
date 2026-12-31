/**
 * Dónde cabe un aviso flotante sin tapar un botón: ni se debe perder su texto ni recibir el toque de quien quiso
 * quitar el aviso. Lo puro: sin DOM. Quien lo usa mide lo que hay (PildoraLibre.tsx).
 */
export interface Caja {
  arriba: number;
  abajo: number;
  izquierda: number;
  derecha: number;
}

/** Aire entre el aviso y un botón: un dedo no cae exacto. */
export const AIRE = 6;
const PASO = 6;

export const seTocan = (a: Caja, b: Caja, aire = 0): boolean =>
  a.izquierda < b.derecha + aire &&
  b.izquierda < a.derecha + aire &&
  a.arriba < b.abajo + aire &&
  b.arriba < a.abajo + aire;

/** Lo que tapa cada lugar, de lo mejor a lo peor. Un botón que se puede tocar, nunca. */
export const TAPA = { nada: 0, texto: 1, apagado: 2, titulo: 3 } as const;

/**
 * Dónde cabe `aviso`, de su lugar hacia arriba y luego hacia abajo; en cada altura, al centro y a los lados. Gana el
 * que tape lo menos grave (`queTapa`) y, entre iguales, el más cercano. null: en todos hay un botón.
 */
export function lugarLibre({
  aviso,
  botones,
  queTapa,
  zona,
  aire = AIRE,
}: {
  aviso: Caja;
  botones: readonly Caja[];
  queTapa: (c: Caja) => number;
  zona: Caja;
  aire?: number;
}): Caja | null {
  const alto = aviso.abajo - aviso.arriba;
  const ancho = aviso.derecha - aviso.izquierda;
  const lados = [...new Set([aviso.izquierda, zona.izquierda, zona.derecha - ancho])];
  const inicio = Math.min(aviso.arriba, zona.abajo - alto);
  const alturas: number[] = [];
  for (let y = inicio; y >= zona.arriba; y -= PASO) alturas.push(y);
  for (let y = inicio + PASO; y + alto <= zona.abajo; y += PASO) alturas.push(y);
  let mejor: { caja: Caja; tapa: number } | null = null;
  for (const y of alturas)
    for (const x of lados) {
      const caja = { arriba: y, abajo: y + alto, izquierda: x, derecha: x + ancho };
      if (botones.some((b) => seTocan(caja, b, aire))) continue;
      const tapa = queTapa(caja);
      if (tapa === TAPA.nada) return caja;
      if (!mejor || tapa < mejor.tapa) mejor = { caja, tapa };
    }
  return mejor?.caja ?? null;
}

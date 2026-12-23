/**
 * Cuánto avanza el calendario (o la cola) junto a la orilla, según el tiempo que pasó y no por
 * cuadro: igual de rápido en una pantalla de 60 Hz que en una de 120.
 */

/** Un cuadro a 60 Hz: la velocidad de la orilla se da en píxeles por cada uno. */
export const CUADRO_MS = 1000 / 60;
/** Lo más que cuenta un cuadro que llega tarde: dos de 60 Hz (a 30 Hz no se pierde velocidad). */
export const TOPE_MS = 2 * CUADRO_MS;

/**
 * Píxeles enteros que toca avanzar en este cuadro y lo que sobra para el siguiente (el navegador
 * redondea el desplazamiento: sin guardarlo, despacio y a 120 Hz no se movería).
 */
export function avanceDeOrilla(
  porCuadro: number,
  pasaronMs: number,
  resto = 0,
): { px: number; resto: number } {
  if (!porCuadro) return { px: 0, resto: 0 };
  const total = (porCuadro * Math.min(Math.max(pasaronMs, 0), TOPE_MS)) / CUADRO_MS + resto;
  // Lo que falta por error de coma flotante (0.9999999) cuenta como entero.
  const px = Math.trunc(total + Math.sign(total) * 1e-6);
  return { px, resto: total - px };
}

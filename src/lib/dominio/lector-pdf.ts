/**
 * Geometría del lector de PDF (pedido 91; maqueta aprobada). Las hojas van una debajo de otra y todas
 * miden lo mismo de ancho. `k` es cuántos px vale una centésima del ancho de la columna: ampliar es
 * cambiar `k`. Lo que se mide «en k» no cambia al ampliar. Sin DOM: lo usa `componentes/pdf/control`.
 */
import type { Medida, Punto } from "./zoom";

/** Columna = 100: la hoja ocupa 98 y deja 1 de cada lado. */
export const ANCHO_HOJA = 98;
export const ENTRE_HOJAS = 1.4;
/** Tope de ancho sin ampliar, en px: una hoja a lo ancho necesita más. */
const TOPE_VERTICAL = 820;
const TOPE_HORIZONTAL = 1080;
/** Pixeles por hoja dibujada: se lee al 400 % sin que el teléfono suelte los lienzos. */
export const PIXELES_POR_HOJA = 6_000_000;

export const kSinAmpliar = (vista: number, primera: Medida) =>
  Math.min(vista, primera.ancho > primera.alto ? TOPE_HORIZONTAL : TOPE_VERTICAL) / 100;

/** Dónde empieza y termina cada hoja, en k desde el principio de la primera. */
export function tramosDe(hojas: readonly Medida[]): { inicio: number; fin: number }[] {
  let y = 0;
  return hojas.map((h) => {
    const inicio = y;
    const fin = inicio + (ANCHO_HOJA * h.alto) / h.ancho;
    y = fin + ENTRE_HOJAS;
    return { inicio, fin };
  });
}

/** Las hojas que se ven entre dos alturas (en k). */
export function hojasEntre(
  tramos: readonly { inicio: number; fin: number }[],
  desde: number,
  hasta: number,
): number[] {
  const vistas: number[] = [];
  for (const [i, t] of tramos.entries()) if (t.fin > desde && t.inicio < hasta) vistas.push(i);
  return vistas;
}

/** «Hoja N»: la última que ya empezó por encima de esa altura (en k). Desde 0. */
export function hojaEn(tramos: readonly { inicio: number }[], altura: number): number {
  let hoja = 0;
  for (const [i, t] of tramos.entries()) if (t.inicio < altura) hoja = i;
  return hoja;
}

/** Margen a cada lado cuando la columna cabe entera. */
export const orillaDe = (vista: number, k: number) => Math.max(0, (vista - 100 * k) / 2);

/** Qué punto de las hojas (en k) está bajo `p` de la vista. */
export function puntoBajo(desplazado: Punto, p: Punto, vista: number, arriba: number, k: number) {
  return {
    x: (desplazado.x + p.x - orillaDe(vista, k)) / k,
    y: (desplazado.y + p.y - arriba) / k,
  };
}

/** Cuánto desplazar para que `ancla` (en k) quede bajo `p` de la vista. */
export function desplazarA(ancla: Punto, p: Punto, vista: number, arriba: number, k: number) {
  return {
    x: ancla.x * k + orillaDe(vista, k) - p.x,
    y: ancla.y * k + arriba - p.y,
  };
}

/** A qué escala se dibuja una hoja (medida en puntos) que se ve de `ancho` px. */
export const escalaDeDibujo = (hoja: Medida, ancho: number, densidad: number) =>
  Math.min((ancho * densidad) / hoja.ancho, Math.sqrt(PIXELES_POR_HOJA / (hoja.ancho * hoja.alto)));

/** ¿Lo dibujado se ve borroso, o gasta de más, a la escala que toca? */
export const hayQueRedibujar = (dibujada: number, toca: number) =>
  dibujada < toca * 0.92 || dibujada > toca * 1.7;

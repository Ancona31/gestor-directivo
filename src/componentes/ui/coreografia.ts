/**
 * Coreografía ÚNICA del cambio de pantalla dentro de una capa (paso de un embudo, y cualquier
 * contenido que se sustituye en su sitio). Regla del dueño (movimiento, 30-nov): "nunca dos
 * textos encimados ni contenido impreso detrás del que entra".
 *
 * Un solo resorte p: 0 → 1 (en el compositor, resorte-compositor.ts) mueve las dos pantallas:
 *
 *   saliente  se desvanece RÁPIDO (opacidad 1 → 0 entre p = 0 y FIN_SALIDA) y se corre poco
 *             (≤ 28 px) hacia atrás. Va DEBAJO de la entrante.
 *   entrante  invisible hasta INICIO_ENTRADA (cuando la saliente ya no existe a la vista);
 *             entra con el resorte desde un recorrido corto y es del todo opaca en FIN_ENTRADA.
 *
 * Como FIN_SALIDA < INICIO_ENTRADA, en NINGÚN valor de p hay dos pantallas visibles a la vez
 * (ni siquiera entre dos fotogramas clave: el hueco cubre más que el paso de muestreo). Con el
 * resorte de 1 · 0.38 s la saliente termina en ~65 ms y la entrante es legible hacia ~150 ms.
 *
 * Interrumpible: si llega otra pantalla a medio camino, la que entraba pasa a ser la saliente
 * desde su opacidad y posición presentes (alfaInicial, xInicial) y se apaga desde ahí.
 * Movimiento reducido (sistema o nivel Mínimo): sin desplazamientos, solo el fundido.
 * Solo transform y opacity.
 */
import type { EstiloCompositor } from "./resorte-compositor";

export const FIN_SALIDA = 0.26;
export const INICIO_ENTRADA = 0.34;
export const FIN_ENTRADA = 0.72;

const sujetar = (x: number) => Math.min(1, Math.max(0, x));

/** Opacidad de la pantalla que sale, para el progreso p del resorte (0 a 1, puede pasarse). */
export function alfaSaliente(p: number, alfaInicial = 1): number {
  return alfaInicial * (1 - sujetar(p / FIN_SALIDA));
}

/** Opacidad de la pantalla que entra. */
export function alfaEntrante(p: number): number {
  return sujetar((p - INICIO_ENTRADA) / (FIN_ENTRADA - INICIO_ENTRADA));
}

/** Recorrido de la entrante (px): corto, como el 40 % tope 160 px de los pasos en CSS. */
export function recorridoEntrada(ancho: number): number {
  return Math.min(ancho * 0.4, 160);
}
/** Recorrido de la saliente (px): apenas un gesto de "se va". */
export function recorridoSalida(ancho: number): number {
  return Math.min(ancho * 0.08, 28);
}

export interface OpcionesCruce {
  /** 1 = avanzar (entra por la derecha), −1 = regresar. */
  direccion: number;
  /** Ancho de la capa (px). */
  ancho: number;
  /** Sin desplazamientos (movimiento reducido o nivel Mínimo). */
  soloFundido: boolean;
  /** Dónde estaba la saliente si la interrumpió este cambio (px y opacidad presentes). */
  xInicial?: number;
  alfaInicial?: number;
}

const f = (n: number) => n.toFixed(2);

/** Estilo de la entrante para el progreso p. */
export function estiloEntrante(p: number, o: OpcionesCruce): EstiloCompositor {
  const x = o.soloFundido ? 0 : o.direccion * (1 - p) * recorridoEntrada(o.ancho);
  return { transform: `translate3d(${f(x)}px,0,0)`, opacity: alfaEntrante(p).toFixed(4) };
}

/** Estilo de la saliente para el progreso p. */
export function estiloSaliente(p: number, o: OpcionesCruce): EstiloCompositor {
  const x0 = o.xInicial ?? 0;
  const x1 = o.soloFundido ? x0 : x0 - o.direccion * recorridoSalida(o.ancho);
  const x = x0 + (x1 - x0) * sujetar(p);
  return {
    transform: `translate3d(${f(x)}px,0,0)`,
    opacity: alfaSaliente(p, o.alfaInicial ?? 1).toFixed(4),
  };
}

/** Posición x (px) presente de una entrante en el progreso p (para heredarla al interrumpir). */
export function xEntrante(p: number, o: OpcionesCruce): number {
  return o.soloFundido ? 0 : o.direccion * (1 - p) * recorridoEntrada(o.ancho);
}

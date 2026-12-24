/**
 * Recorte en el navegador: prepara las versiones reducidas de la foto para mostrar y para detectar
 * la hoja, y aplica la corrección de perspectiva a resolución de salida. La matemática es pura y está
 * en recorte.ts; el trabajo con lienzos, en procesar-foto.ts, y lo hace el taller fuera del hilo
 * principal (taller.ts). Solo en el navegador.
 */
import type { Cuadrilatero, Deteccion, Lienzo, Marco } from "./recorte";
import {
  detectarEnVista,
  ErrorRecorte,
  LADO_VISTA,
  soltarLienzo,
  type Salida,
} from "./procesar-foto";
import { trabajar } from "./taller";

export { detectarEnVista, ErrorRecorte, LADO_VISTA, soltarLienzo, type Salida };

export interface FotoPreparada {
  /** Medidas de la foto orientada completa. */
  ancho: number;
  alto: number;
  /** Versión de pantalla (también la usa la lupa). */
  vista: HTMLCanvasElement;
  /** La hoja propuesta; null si se preparó sin buscarla (abre en el marco recto). */
  deteccion: Deteccion | null;
}

function enLienzo(vista: HTMLCanvasElement | ImageBitmap): HTMLCanvasElement {
  if (vista instanceof HTMLCanvasElement) return vista;
  const c = document.createElement("canvas");
  c.width = vista.width;
  c.height = vista.height;
  const ctx = c.getContext("2d");
  if (!ctx) throw new ErrorRecorte("lienzo", "El navegador no permite procesar la foto");
  ctx.drawImage(vista, 0, 0);
  vista.close();
  return c;
}

/**
 * Versión de pantalla y, con `detectar` (por omisión, como siempre), propuesta de esquinas. El
 * marco recto no la necesita al abrir: se busca al tocar «Enderezar hoja» (detectarEnVista).
 */
export async function prepararFoto(
  original: Blob,
  { detectar = true }: { detectar?: boolean } = {},
): Promise<FotoPreparada> {
  const { vista, ...medidas } = await trabajar("preparar", original, detectar);
  const c = enLienzo(vista);
  // Se muestra tal cual en el escenario del recorte (ocupa su caja).
  c.style.width = "100%";
  c.style.height = "100%";
  c.style.display = "block";
  c.setAttribute("aria-hidden", "true");
  c.dataset.vistaRecorte = "";
  return { ...medidas, vista: c };
}

/**
 * Endereza el cuadrilátero (normalizado) de la foto y devuelve un JPEG de lado mayor ≤
 * `ladoSalida`. Con `salida`, ya queda comprimido para guardarse (una sola compresión); sin ella, en
 * calidad alta para que lo comprima quien lo pidió.
 */
export function aplicarRecorte(
  original: Blob,
  esquinas: Cuadrilatero,
  ladoSalida: number,
  salida?: Salida,
): Promise<Blob> {
  return trabajar("recortarHoja", original, esquinas, ladoSalida, salida);
}

/**
 * Recorte recto (el marco): `marco` en unidades de `lienzoMarco` (los píxeles de la foto orientada
 * completa). Lee la foto a la escala justa (escalaDeFuente, ≤ 3200 px) y copia el rectángulo a un
 * JPEG de lado mayor ≤ `ladoSalida` con el suavizado del navegador: sin perspectiva ni muestreo
 * propio, así no pierde nitidez.
 */
export function aplicarRecorteRecto(
  original: Blob,
  marco: Marco,
  lienzoMarco: Lienzo,
  ladoSalida: number,
  salida?: Salida,
): Promise<Blob> {
  return trabajar("recortarRecto", original, marco, lienzoMarco, ladoSalida, salida);
}

/** La foto completa, sin recortar, ya comprimida para guardarse. */
export const comprimirPara = (original: Blob, ladoSalida: number, salida: Salida): Promise<Blob> =>
  trabajar("comprimir", original, ladoSalida, salida);

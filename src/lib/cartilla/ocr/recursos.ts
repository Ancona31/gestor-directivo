/**
 * Archivos estáticos del OCR local (Tesseract.js), servidos desde el propio sitio: nunca desde
 * un CDN (frontera; scripts/verificar-frontera.mjs). `scripts/copiar-ocr.mjs` los copia de
 * node_modules a public/ocr/<versión>/ antes de `next dev` y `next build`; no se versionan en
 * git. El service worker (public/sw.js) guarda solo esta carpeta.
 */

/** Versión de tesseract.js; nombra la carpeta para que una actualización no use caché vieja. */
export const VERSION_OCR = "7.0.0";

export const RUTA_OCR = `/ocr/${VERSION_OCR}`;

/** Rutas relativas al sitio. El worker corre desde un blob: necesita URLs absolutas. */
export const RECURSOS_OCR = {
  worker: `${RUTA_OCR}/worker.min.js`,
  /** Carpeta: Tesseract elige la variante (relaxed SIMD, SIMD o básica) según el equipo. */
  nucleo: `${RUTA_OCR}/nucleo`,
  /** Carpeta con spa.traineddata.gz (modelo LSTM "best_int" de español). */
  idioma: `${RUTA_OCR}/idioma`,
} as const;

/** URL absoluta de un recurso del OCR en este origen. */
export function urlOcr(ruta: string, origen = globalThis.location?.origin ?? ""): string {
  return new URL(ruta, origen).href;
}

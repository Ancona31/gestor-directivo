/**
 * Archivos estáticos del OCR local, servidos desde el propio sitio: nunca desde un CDN
 * (frontera; scripts/verificar-frontera.mjs). `scripts/copiar-ocr.mjs` los deja en public/ocr/
 * antes de `next dev` y `next build` (no se versionan en git) y escribe public/ocr/manifiesto.json
 * con el tamaño de cada uno (para medir el progreso de la primera descarga). El service worker
 * (public/sw.js) guarda solo esta carpeta.
 */

/** Versión de tesseract.js; nombra la carpeta para que una actualización no use caché vieja. */
export const VERSION_OCR = "7.0.0";
/** Versión de onnxruntime-web (motor de PaddleOCR). */
export const VERSION_ORT = "1.31.1";
/**
 * Modelos PP-OCRv5 móviles (Apache-2.0, publicados por PaddlePaddle en formato ONNX): detección
 * y reconocimiento latino. La carpeta lleva las revisiones fijadas en scripts/copiar-ocr.mjs.
 */
export const VERSION_PADDLE = "ppocrv5-e6f4fa8-89d3a50";

export const RUTA_OCR = `/ocr/${VERSION_OCR}`;

/** Rutas relativas al sitio. El worker de Tesseract corre desde un blob: URLs absolutas. */
export const RECURSOS_OCR = {
  worker: `${RUTA_OCR}/worker.min.js`,
  /** Carpeta del núcleo: variante con SIMD o básica según el equipo. */
  nucleo: `${RUTA_OCR}/nucleo`,
  /** Carpeta con spa.traineddata.gz (modelo LSTM "best_int" de español). */
  idioma: `${RUTA_OCR}/idioma`,
} as const;

export const RECURSOS_PADDLE = {
  /** Runtime de onnxruntime-web (WebAssembly SIMD, un hilo). */
  runtime: `/ocr/ort/${VERSION_ORT}/ort-wasm-simd-threaded.wasm`,
  /** Pegamento JavaScript del runtime (lo importa el worker). */
  pegamento: `/ocr/ort/${VERSION_ORT}/ort-wasm-simd-threaded.mjs`,
  deteccion: `/ocr/paddle/${VERSION_PADDLE}/det.onnx`,
  reconocimiento: `/ocr/paddle/${VERSION_PADDLE}/rec-latin.onnx`,
} as const;

/** URL absoluta de un recurso del OCR en este origen. */
export function urlOcr(ruta: string, origen = globalThis.location?.origin ?? ""): string {
  return new URL(ruta, origen).href;
}

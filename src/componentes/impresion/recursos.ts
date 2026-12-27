/**
 * pdf.js local (vista previa con todas las hojas e impresión en escritorio). Su worker se sirve
 * desde el propio sitio, nunca desde un CDN (frontera): scripts/copiar-pdfjs.mjs lo copia de
 * node_modules a public/pdfjs/<versión>/ antes de `next dev` y `next build`, y falla si la versión
 * instalada no es esta.
 */
export const VERSION_PDFJS = "6.5.438";
export const RUTA_WORKER_PDFJS = `/pdfjs/${VERSION_PDFJS}/pdf.worker.min.mjs`;
/** Los decodificadores de los escáneres (JBIG2 y JPEG 2000) y del color; se bajan solo si el PDF los usa. */
export const RUTA_DECODIFICADORES_PDFJS = `/pdfjs/${VERSION_PDFJS}/wasm/`;

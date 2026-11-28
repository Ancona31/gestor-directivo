import { Font } from "@react-pdf/renderer";

/**
 * Tipografía estándar PDF (Helvetica): no requiere archivos, el texto queda
 * vectorial y seleccionable, y su codificación (WinAnsi) cubre acentos, ñ, ü,
 * ¿ y ¡. Si algún día se necesitan glifos fuera de Latin-1, registrar aquí una
 * TTF con Font.register.
 */
export const FUENTE = "Helvetica";
export const FUENTE_NEGRITA = "Helvetica-Bold";

let listo = false;

/**
 * Desactiva la división silábica automática (sus patrones son del inglés y
 * partirían palabras en español con guiones incorrectos). Idempotente.
 */
export function prepararTipografia(): void {
  if (listo) return;
  Font.registerHyphenationCallback((palabra) => [palabra]);
  listo = true;
}

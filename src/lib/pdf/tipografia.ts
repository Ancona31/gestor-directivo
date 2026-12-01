import path from "node:path";
import { Font } from "@react-pdf/renderer";

/**
 * Tipografía incrustada: Inter 4.0 (SIL OFL 1.1, ver `fuentes/OFL.txt`).
 * Va subconjuntada dentro del PDF, así que se ve igual en cualquier visor o
 * impresora. Se lee del disco: solo para render en servidor (Node). La ruta de
 * `next.config.ts` (outputFileTracingIncludes) la incluye en el despliegue.
 */
export const FUENTE = "Inter";

export const PESO = { regular: 400, medio: 500, semi: 600 } as const;

/** Números tabulares: columnas de cifras alineadas (NSS, fechas, labs). */
export const TABULAR = { fontFeatureSettings: ["tnum"] };

const DIRECTORIO = path.join(process.cwd(), "src", "lib", "pdf", "fuentes");

let listo = false;

/** Más larga que esto, una "palabra" (folio, clave) puede no caber en una columna angosta. */
const PALABRA_LARGA = 16;

/**
 * Sin división silábica (los patrones son del inglés), salvo las palabras muy largas sin
 * espacios (folios como "ENVIO-PRUEBA-0001"): se ofrecen cortes tras guion, diagonal, punto o
 * guion bajo y, si aún quedan tramos largos, cada 10 caracteres, para que nunca se salgan de su
 * celda ni se monten sobre la vecina.
 */
export function partirPalabraLarga(palabra: string): string[] {
  if (palabra.length <= PALABRA_LARGA) return [palabra];
  return (palabra.match(/[^-/_.]*[-/_.]?/g) ?? [palabra])
    .filter(Boolean)
    .flatMap((tramo) => tramo.match(/.{1,10}/g) ?? [tramo]);
}

/** Registra Inter y desactiva la división silábica (patrones del inglés). Idempotente. */
export function prepararTipografia(): void {
  if (listo) return;
  Font.register({
    family: FUENTE,
    fonts: [
      { src: path.join(DIRECTORIO, "Inter-Regular.otf"), fontWeight: PESO.regular },
      { src: path.join(DIRECTORIO, "Inter-Medium.otf"), fontWeight: PESO.medio },
      { src: path.join(DIRECTORIO, "Inter-SemiBold.otf"), fontWeight: PESO.semi },
    ],
  });
  Font.registerHyphenationCallback(partirPalabraLarga);
  listo = true;
}

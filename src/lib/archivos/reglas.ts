import type { Database } from "@/tipos/bd";

/**
 * Reglas de archivos compartidas por navegador y servidor (F0-14). Las que deciden permisos
 * viven en la base (0018: app.cargadores_de_tipo_archivo, app.lectores_de_tipo_archivo,
 * app.limite_bytes_bucket); aquí solo lo que la interfaz necesita para avisar antes de subir.
 */

export type TipoArchivo = Database["public"]["Enums"]["tipo_archivo"];
export type Archivo = Database["public"]["Tables"]["archivos"]["Row"];

/** Lado mayor de una foto tras comprimirla: legible para OCR y ligera para el celular. */
export const LADO_MAXIMO_FOTO = 1600;
/** Calidad JPEG de la foto comprimida (0–1). */
export const CALIDAD_FOTO = 0.8;
/** Tope de la cartilla en la base (bucket temporal): 10 MB. */
export const BYTES_MAXIMOS_CARTILLA = 10 * 1024 * 1024;

/**
 * Adjuntos del paciente (ronda 3, 0077). Topes de la base (app.limite_bytes_tipo_archivo) y el
 * objetivo de compresión de la foto de un estudio: legible para una radiografía (lado mayor
 * 2000 px; una Rx de tórax fotografiada de la pantalla conserva costillas y trazos a esa
 * escala) y ligera (300–500 KB). Si a 2000 px no baja de 500 KB, se baja la calidad hasta 0.6
 * y luego el lado hasta 1600 px; lo que salga, mientras no pase de 3 MB, se acepta.
 * El documento es un PDF (se arma en el cliente con las fotos ya comprimidas): hasta 10 MB.
 */
export const BYTES_MAXIMOS_ESTUDIO = 3 * 1024 * 1024;
export const BYTES_MAXIMOS_DOCUMENTO = 10 * 1024 * 1024;
export const OBJETIVO_ESTUDIO = Object.freeze({
  ladoMaximo: 2000,
  ladoMinimo: 1600,
  calidadInicial: 0.82,
  calidadMinima: 0.6,
  bytesObjetivo: 500 * 1024,
});
export const MIMES_ESTUDIO: readonly string[] = ["image/jpeg", "image/png", "image/webp"];
export const MIMES_DOCUMENTO: readonly string[] = ["application/pdf"];

/** Tope por tipo de adjunto (igual que la base). */
export function bytesMaximosAdjunto(tipo: "estudio" | "documento"): number {
  return tipo === "estudio" ? BYTES_MAXIMOS_ESTUDIO : BYTES_MAXIMOS_DOCUMENTO;
}

/** Con qué lado y calidad se comprime en cada intento. */
export interface IntentoDeCompresion {
  ladoMaximo: number;
  calidad: number;
}

/**
 * Siguiente intento de compresión del estudio tras uno que pesó `bytes`, o null si ya está bien
 * (≤ objetivo) o ya no se puede bajar más (entonces se usa el último, si cabe en el tope).
 * Primero baja la calidad de 0.08 en 0.08 hasta 0.6; luego el lado a 1600 px con calidad 0.7.
 */
export function siguienteIntentoEstudio(
  intento: IntentoDeCompresion,
  bytes: number,
): IntentoDeCompresion | null {
  const o = OBJETIVO_ESTUDIO;
  if (bytes <= o.bytesObjetivo) return null;
  if (intento.calidad - 0.08 >= o.calidadMinima - 1e-9) {
    return {
      ladoMaximo: intento.ladoMaximo,
      calidad: Math.round((intento.calidad - 0.08) * 100) / 100,
    };
  }
  if (intento.ladoMaximo > o.ladoMinimo) return { ladoMaximo: o.ladoMinimo, calidad: 0.7 };
  return null;
}

/** Vida de una URL firmada de lectura: corta; se pide otra al volver a abrir. */
export const SEGUNDOS_URL_LECTURA = 60;
const SEGUNDOS_MINIMOS = 10;
const SEGUNDOS_MAXIMOS = 300;

/** Acota la vida de una URL firmada de lectura a [10 s, 5 min]. */
export function segundosDeLectura(pedidos: number = SEGUNDOS_URL_LECTURA): number {
  if (!Number.isFinite(pedidos)) return SEGUNDOS_URL_LECTURA;
  return Math.min(SEGUNDOS_MAXIMOS, Math.max(SEGUNDOS_MINIMOS, Math.round(pedidos)));
}

/**
 * Dimensiones de la foto reducida: el lado mayor no pasa de `ladoMaximo` y se conserva la
 * proporción. Nunca agranda.
 */
export function dimensionesReducidas(
  ancho: number,
  alto: number,
  ladoMaximo: number = LADO_MAXIMO_FOTO,
): { ancho: number; alto: number } {
  if (!(ancho > 0 && alto > 0 && ladoMaximo > 0)) {
    throw new Error("Dimensiones inválidas");
  }
  const escala = Math.min(1, ladoMaximo / Math.max(ancho, alto));
  return {
    ancho: Math.max(1, Math.round(ancho * escala)),
    alto: Math.max(1, Math.round(alto * escala)),
  };
}

/** Bytes en hexadecimal (minúsculas), p. ej. para mostrar el SHA-256 de una evidencia. */
export function hexDeBytes(bytes: ArrayBuffer | Uint8Array): string {
  const arreglo = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return Array.from(arreglo, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Literal bytea de Postgres para PostgREST (`\x` + hex). */
export function byteaDeHex(hex: string): string {
  if (!/^[0-9a-f]{64}$/.test(hex)) throw new Error("Se esperaba un SHA-256 en hexadecimal");
  return `\\x${hex}`;
}

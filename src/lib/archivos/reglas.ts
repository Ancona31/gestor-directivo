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

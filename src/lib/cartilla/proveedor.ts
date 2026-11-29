/**
 * Contrato del proveedor que transcribe la foto (Gemini en producción, el falso en pruebas y en
 * la muestra). El proveedor solo transcribe; normalizar, comprobar y decidir la confianza es de
 * `procesarLectura`, igual para todos los proveedores.
 */
import type { LecturaCruda } from "./tipos";

export type MimeFoto = "image/jpeg" | "image/png" | "image/webp";

/** Foto ya comprimida en el navegador (src/lib/archivos/comprimir.ts). Solo vive en memoria. */
export interface FotoCartilla {
  bytes: Uint8Array;
  mime: MimeFoto;
}

export interface OpcionesLectura {
  /** Para abandonar la lectura si el usuario se va o se agota el tiempo de la petición. */
  senal?: AbortSignal;
}

export interface LectorCartilla {
  /** Nombre corto del proveedor ("gemini", "falso"), para la auditoría de uso. */
  readonly nombre: string;
  leer(foto: FotoCartilla, opciones?: OpcionesLectura): Promise<LecturaCruda>;
}

/**
 * Errores tipados del lector. El navegador solo recibe el código y un mensaje genérico; nunca el
 * detalle del proveedor (podría citar lo que leyó).
 */
export type CodigoErrorLector =
  /** No hay clave del proveedor: el embudo ofrece "Escribir a mano". */
  | "no_configurado"
  /** La foto no es una imagen aceptada o pasa del tamaño. */
  | "foto_invalida"
  /** El proveedor no respondió a tiempo (tras el reintento). */
  | "tiempo_agotado"
  /** El proveedor limitó las peticiones (cuota). */
  | "cuota"
  /** El proveedor falló o rechazó la petición. */
  | "servicio"
  /** El proveedor respondió algo que no cumple el esquema. */
  | "respuesta_invalida"
  /** El proveedor se negó a procesar la imagen (filtros de seguridad). */
  | "bloqueado";

export class ErrorLector extends Error {
  constructor(
    readonly codigo: CodigoErrorLector,
    mensaje: string,
    /** Si vale la pena el reintento único. */
    readonly reintentable = false,
  ) {
    super(mensaje);
    this.name = "ErrorLector";
  }
}

/** Tope de la foto que acepta el lector (ya comprimida pesa ~0.2–0.6 MB). */
export const BYTES_MAXIMOS_FOTO_LECTOR = 3 * 1024 * 1024;
/** Una foto de menos de esto no puede traer una cartilla legible. */
export const BYTES_MINIMOS_FOTO_LECTOR = 2 * 1024;

/** Tipo real de la imagen por sus primeros bytes (no por lo que declare el navegador). */
export function mimeDeBytes(bytes: Uint8Array): MimeFoto | null {
  const b = bytes;
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (
    b.length >= 8 &&
    b[0] === 0x89 &&
    b[1] === 0x50 &&
    b[2] === 0x4e &&
    b[3] === 0x47 &&
    b[4] === 0x0d &&
    b[5] === 0x0a &&
    b[6] === 0x1a &&
    b[7] === 0x0a
  )
    return "image/png";
  if (
    b.length >= 12 &&
    String.fromCharCode(b[0], b[1], b[2], b[3]) === "RIFF" &&
    String.fromCharCode(b[8], b[9], b[10], b[11]) === "WEBP"
  )
    return "image/webp";
  return null;
}

/** Valida tamaño y tipo de la foto; lanza ErrorLector("foto_invalida") si no sirve. */
export function fotoDeBytes(bytes: Uint8Array): FotoCartilla {
  if (bytes.length < BYTES_MINIMOS_FOTO_LECTOR || bytes.length > BYTES_MAXIMOS_FOTO_LECTOR) {
    throw new ErrorLector("foto_invalida", "La foto está vacía o pesa demasiado.");
  }
  const mime = mimeDeBytes(bytes);
  if (!mime) throw new ErrorLector("foto_invalida", "La foto no es JPEG, PNG ni WebP.");
  return { bytes, mime };
}

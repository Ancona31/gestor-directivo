import { CALIDAD_FOTO, LADO_MAXIMO_FOTO, OBJETIVO_ESTUDIO } from "./reglas";
import { trabajar } from "./taller";

export { fotoOrientada } from "./procesar-foto";
export { prepararTaller } from "./taller";

/**
 * Compresión de fotos en el navegador antes de subirlas (H-31): las funciones de Vercel no
 * reciben el archivo; el celular lo reduce y lo sube directo a Storage con la URL firmada.
 * Volver a codificar también quita los metadatos EXIF (ubicación GPS, modelo del teléfono), así
 * que la orientación queda en los píxeles: lo guardado nunca sale girado ni en espejo.
 * El trabajo lo hace el taller, fuera del hilo principal (procesar-foto.ts y taller.ts).
 */
export async function comprimirFoto(
  original: Blob,
  opciones: { ladoMaximo?: number; calidad?: number } = {},
): Promise<Blob> {
  return trabajar("comprimir", original, opciones.ladoMaximo ?? LADO_MAXIMO_FOTO, {
    calidad: opciones.calidad ?? CALIDAD_FOTO,
  });
}

/**
 * Foto de un estudio (Rx, TAC, RM…) para guardarla en el paciente: lado mayor 2000 px y
 * ~300–500 KB, bajando calidad y luego tamaño mientras pese de más (reglas.ts,
 * siguienteIntentoEstudio). Falla si ni así cabe en el tope de la base (3 MB).
 */
export async function comprimirEstudio(original: Blob): Promise<Blob> {
  return trabajar("comprimir", original, OBJETIVO_ESTUDIO.ladoMaximo, "estudio");
}

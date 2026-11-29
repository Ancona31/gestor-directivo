import {
  BYTES_MAXIMOS_ESTUDIO,
  CALIDAD_FOTO,
  LADO_MAXIMO_FOTO,
  OBJETIVO_ESTUDIO,
  dimensionesReducidas,
  siguienteIntentoEstudio,
} from "./reglas";

/**
 * Compresión de fotos en el navegador antes de subirlas (H-31): las funciones de Vercel no
 * reciben el archivo; el celular lo reduce y lo sube directo a Storage con la URL firmada.
 * Volver a codificar también quita los metadatos EXIF (ubicación GPS, modelo del teléfono).
 * Solo en el navegador: usa createImageBitmap y canvas.
 */
export async function comprimirFoto(
  original: Blob,
  opciones: { ladoMaximo?: number; calidad?: number } = {},
): Promise<Blob> {
  const ladoMaximo = opciones.ladoMaximo ?? LADO_MAXIMO_FOTO;
  const calidad = opciones.calidad ?? CALIDAD_FOTO;
  // "from-image" respeta la orientación EXIF (la foto no sale de lado).
  const imagen = await createImageBitmap(original, { imageOrientation: "from-image" });
  try {
    const { ancho, alto } = dimensionesReducidas(imagen.width, imagen.height, ladoMaximo);
    const lienzo = document.createElement("canvas");
    lienzo.width = ancho;
    lienzo.height = alto;
    const contexto = lienzo.getContext("2d");
    if (!contexto) throw new Error("El navegador no permite procesar la foto");
    contexto.drawImage(imagen, 0, 0, ancho, alto);
    const comprimida = await new Promise<Blob | null>((resolver) =>
      lienzo.toBlob(resolver, "image/jpeg", calidad),
    );
    if (!comprimida) throw new Error("No se pudo comprimir la foto");
    return comprimida;
  } finally {
    imagen.close();
  }
}

/**
 * Foto de un estudio (Rx, TAC, RM…) para guardarla en el paciente: lado mayor 2000 px y
 * ~300–500 KB, bajando calidad y luego tamaño mientras pese de más (reglas.ts,
 * siguienteIntentoEstudio). Falla si ni así cabe en el tope de la base (3 MB).
 */
export async function comprimirEstudio(original: Blob): Promise<Blob> {
  let intento: { ladoMaximo: number; calidad: number } = {
    ladoMaximo: OBJETIVO_ESTUDIO.ladoMaximo,
    calidad: OBJETIVO_ESTUDIO.calidadInicial,
  };
  let foto = await comprimirFoto(original, intento);
  for (
    let otro = siguienteIntentoEstudio(intento, foto.size);
    otro;
    otro = siguienteIntentoEstudio(intento, foto.size)
  ) {
    intento = otro;
    foto = await comprimirFoto(original, intento);
  }
  if (foto.size > BYTES_MAXIMOS_ESTUDIO) throw new Error("La foto pesa demasiado aun comprimida");
  return foto;
}

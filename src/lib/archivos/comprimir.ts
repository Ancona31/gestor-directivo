import {
  BYTES_MAXIMOS_ESTUDIO,
  CALIDAD_FOTO,
  LADO_MAXIMO_FOTO,
  OBJETIVO_ESTUDIO,
  dimensionesReducidas,
  siguienteIntentoEstudio,
} from "./reglas";
import {
  dimensionesJpeg,
  dimensionesOrientadas,
  orientacionExif,
  orientacionPendiente,
  transformacionOrientacion,
} from "./orientacion";

/**
 * Compresión de fotos en el navegador antes de subirlas (H-31): las funciones de Vercel no
 * reciben el archivo; el celular lo reduce y lo sube directo a Storage con la URL firmada.
 * Volver a codificar también quita los metadatos EXIF (ubicación GPS, modelo del teléfono), así
 * que la orientación queda en los píxeles: lo guardado nunca sale girado ni en espejo.
 * Solo en el navegador: usa <img> y canvas.
 */
export async function comprimirFoto(
  original: Blob,
  opciones: { ladoMaximo?: number; calidad?: number } = {},
): Promise<Blob> {
  const ladoMaximo = opciones.ladoMaximo ?? LADO_MAXIMO_FOTO;
  const calidad = opciones.calidad ?? CALIDAD_FOTO;
  const foto = await fotoOrientada(original);
  try {
    const { ancho, alto } = dimensionesReducidas(foto.ancho, foto.alto, ladoMaximo);
    const lienzo = document.createElement("canvas");
    lienzo.width = ancho;
    lienzo.height = alto;
    const contexto = lienzo.getContext("2d");
    if (!contexto) throw new Error("El navegador no permite procesar la foto");
    foto.pintar(contexto, ancho, alto);
    const comprimida = await new Promise<Blob | null>((resolver) =>
      lienzo.toBlob(resolver, "image/jpeg", calidad),
    );
    if (!comprimida) throw new Error("No se pudo comprimir la foto");
    return comprimida;
  } finally {
    foto.cerrar();
  }
}

/**
 * Decodifica la foto ya orientada como debe verse (orientacion.ts): con un <img>, que aplica la
 * etiqueta EXIF en todos los navegadores, y girándola aquí si el navegador no lo hizo. Nunca
 * espeja: el resultado es la foto tal como la vio la cámara trasera.
 */
export async function fotoOrientada(original: Blob): Promise<{
  ancho: number;
  alto: number;
  /** Pinta la foto orientada llenando ancho × alto del contexto. */
  pintar: (ctx: CanvasRenderingContext2D, ancho: number, alto: number) => void;
  cerrar: () => void;
}> {
  const cabeza = new Uint8Array(await original.slice(0, 256 * 1024).arrayBuffer());
  const orientacion = orientacionExif(cabeza);
  const guardada = dimensionesJpeg(cabeza);
  const url = URL.createObjectURL(original);
  const img = new Image();
  img.decoding = "async";
  img.src = url;
  try {
    await img.decode();
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
  const entregada = { ancho: img.naturalWidth, alto: img.naturalHeight };
  const pendiente = orientacionPendiente(orientacion, guardada, entregada);
  const { ancho, alto } = dimensionesOrientadas(entregada.ancho, entregada.alto, pendiente);
  return {
    ancho,
    alto,
    pintar: (ctx, w, h) => {
      ctx.save();
      // Los píxeles entregados, escalados a la caja final antes de orientar.
      const [aw, ah] = pendiente >= 5 ? [h, w] : [w, h];
      ctx.setTransform(...transformacionOrientacion(pendiente, aw, ah));
      ctx.drawImage(img, 0, 0, aw, ah);
      ctx.restore();
    },
    cerrar: () => URL.revokeObjectURL(url),
  };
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

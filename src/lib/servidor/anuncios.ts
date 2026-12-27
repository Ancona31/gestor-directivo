import sharp from "sharp";
import { tipoDeImagenPorContenido } from "@/lib/acceso/recorte-circulo";
import type { SesionJefe } from "@/lib/datos/jefatura/comun";

/**
 * Las imágenes de los anuncios de la tele (1455). Se guarda siempre un JPG hecho aquí, sin metadatos, y solo lo sube el servidor
 * (privilegiado/imagen-de-anuncio.ts). El jefe la lee con su sesión: la política pide que un anuncio suyo la use.
 */

export const ALMACEN = "anuncios";
export const RUTA_ANUNCIO = /^[0-9a-f-]{36}\/anuncio-[0-9a-f-]{36}\.jpg$/;
const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export const rutaDe = ({ jefe }: SesionJefe, imagen: string) =>
  `${jefe.servicioId}/anuncio-${imagen}.jpg`;

/** Llena una tele de 1080 renglones. Lo transparente queda blanco. null: no es una foto que se pueda leer. */
export async function comoAnuncio(bytes: Uint8Array): Promise<Buffer | null> {
  if (!["jpeg", "png", "webp"].includes(tipoDeImagenPorContenido(bytes) ?? "")) return null;
  try {
    return await sharp(bytes, { limitInputPixels: 40_000_000 })
      .rotate()
      .resize({ width: 1600, height: 1080, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#fff" })
      .jpeg({ quality: 80 })
      .toBuffer();
  } catch {
    return null;
  }
}

export async function leerImagen(s: SesionJefe, imagen: string): Promise<ArrayBuffer | null> {
  if (!ID.test(imagen)) return null;
  const { data } = await s.cliente.storage.from(ALMACEN).download(rutaDe(s, imagen));
  return data ? data.arrayBuffer() : null;
}

/**
 * Foto de perfil en el servidor (0809): lo que manda el navegador se revisa por su CONTENIDO (firma
 * de los primeros bytes y que sharp la pueda decodificar; nunca por la extensión ni por el tipo que
 * declara el navegador) y se vuelve a codificar a WebP de 512 × 512, sin metadatos (sharp no los
 * copia si no se le pide). Así lo guardado nunca trae EXIF, GPS ni otro contenido escondido.
 * Sin dependencias de Supabase: se prueba con imágenes generadas.
 */
import sharp from "sharp";
import {
  BYTES_MAXIMOS_ENVIO_FOTO,
  BYTES_MAXIMOS_FOTO_PERFIL,
  LADO_FOTO_PERFIL,
  MENSAJES_FOTO,
  tipoDeImagenPorContenido,
  type ProblemaFoto,
} from "@/lib/acceso/recorte-circulo";

/** Lado mínimo del original: menos que esto se ve borroso en el avatar grande. */
const LADO_MINIMO = 96;

export class ErrorFotoPerfil extends Error {
  constructor(readonly problema: ProblemaFoto) {
    super(MENSAJES_FOTO[problema]);
    this.name = "ErrorFotoPerfil";
  }
}

/** Valida y vuelve a codificar a WebP 512 × 512 (recorte centrado si no viene cuadrada). */
export async function fotoPerfilComoWebp(bytes: Uint8Array): Promise<Buffer> {
  if (bytes.byteLength === 0) throw new ErrorFotoPerfil("ilegible");
  if (bytes.byteLength > BYTES_MAXIMOS_ENVIO_FOTO) throw new ErrorFotoPerfil("grande");
  const tipo = tipoDeImagenPorContenido(bytes);
  if (tipo === "heic") throw new ErrorFotoPerfil("heic");
  if (!tipo) throw new ErrorFotoPerfil("tipo");

  const entrada = Buffer.from(bytes);
  let ancho = 0;
  let alto = 0;
  try {
    const meta = await sharp(entrada, { limitInputPixels: 40_000_000, failOn: "error" }).metadata();
    // La firma y lo que sharp decodifica deben coincidir (un PNG disfrazado de JPEG, no).
    if (meta.format !== tipo) throw new ErrorFotoPerfil("tipo");
    ancho = meta.width ?? 0;
    alto = meta.height ?? 0;
  } catch (e) {
    if (e instanceof ErrorFotoPerfil) throw e;
    throw new ErrorFotoPerfil("ilegible");
  }
  if (Math.min(ancho, alto) < LADO_MINIMO) throw new ErrorFotoPerfil("pequena");

  const codificar = (calidad: number) =>
    sharp(entrada, { limitInputPixels: 40_000_000, failOn: "error" })
      .rotate()
      .resize(LADO_FOTO_PERFIL, LADO_FOTO_PERFIL, { fit: "cover", position: "centre" })
      .flatten({ background: "#ffffff" })
      .webp({ quality: calidad, effort: 4 })
      .toBuffer();
  try {
    for (const calidad of [82, 70, 55]) {
      const webp = await codificar(calidad);
      if (webp.length <= BYTES_MAXIMOS_FOTO_PERFIL) return webp;
    }
  } catch {
    throw new ErrorFotoPerfil("ilegible");
  }
  throw new ErrorFotoPerfil("grande");
}

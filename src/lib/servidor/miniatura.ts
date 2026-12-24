import sharp from "sharp";

/** Lado mayor de una miniatura, en píxeles. */
export const LADO_MINIATURA = 320;
/** Lo que pesa a lo mucho (también lo exige la base, 1301): cuatro caben en un viaje de 80 KB. */
export const BYTES_MINIATURA = 14 * 1024;
/** Una foto de teléfono llega a 48 megapíxeles; más que esto es un archivo dañado o malicioso. */
const PIXELES_MAXIMOS = 50_000_000;
const SEGUNDOS_MAXIMOS = 3;

/**
 * La miniatura de una foto: 320 px de lado mayor, derecha según su orientación EXIF y sin ningún
 * metadato (sharp no los copia). null si la imagen no se deja leer, es enorme o tarda demasiado: la
 * foto se sigue viendo completa, solo no tiene miniatura.
 */
export async function hacerMiniatura(bytes: Uint8Array): Promise<Buffer | null> {
  try {
    const chica = await sharp(bytes, { limitInputPixels: PIXELES_MAXIMOS })
      .timeout({ seconds: SEGUNDOS_MAXIMOS })
      .rotate()
      .resize(LADO_MINIATURA, LADO_MINIATURA, { fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .toColourspace("srgb")
      .png()
      .toBuffer();
    for (const quality of [78, 62, 45, 25, 5]) {
      const webp = await sharp(chica).webp({ quality }).toBuffer();
      if (webp.length <= BYTES_MINIATURA) return webp;
    }
  } catch {
    // Dañada, enorme o lenta.
  }
  return null;
}

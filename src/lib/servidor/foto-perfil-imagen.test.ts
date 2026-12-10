import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { BYTES_MAXIMOS_ENVIO_FOTO } from "@/lib/acceso/recorte-circulo";
import { ErrorFotoPerfil, fotoPerfilComoWebp } from "./foto-perfil-imagen";

/**
 * Solo imágenes generadas (degradados y figuras), nunca fotos de personas.
 */
async function generada(
  formato: "jpeg" | "png" | "webp",
  ancho = 900,
  alto = 600,
  conExif = false,
): Promise<Uint8Array> {
  const svg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${alto}">
      <defs><linearGradient id="g"><stop offset="0" stop-color="#3b82f6"/><stop offset="1" stop-color="#f59e0b"/></linearGradient></defs>
      <rect width="100%" height="100%" fill="url(#g)"/>
      <circle cx="${ancho / 2}" cy="${alto / 2}" r="${Math.min(ancho, alto) / 3}" fill="#10b981"/>
    </svg>`,
  );
  let img = sharp(svg)[formato]();
  if (conExif) img = img.withExif({ IFD0: { Copyright: "Prueba", Make: "Ficticio" } });
  return new Uint8Array(await img.toBuffer());
}

async function problema(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    if (e instanceof ErrorFotoPerfil) return e.problema;
    throw e;
  }
  throw new Error("Debió fallar");
}

describe("foto de perfil en el servidor (0809)", () => {
  it("JPEG, PNG y WebP salen como WebP de 512 × 512", async () => {
    for (const f of ["jpeg", "png", "webp"] as const) {
      const salida = await fotoPerfilComoWebp(await generada(f));
      const meta = await sharp(salida).metadata();
      expect(meta.format).toBe("webp");
      expect([meta.width, meta.height]).toEqual([512, 512]);
      expect(salida.length).toBeLessThanOrEqual(262_144);
    }
  });

  it("quita los metadatos EXIF", async () => {
    const entrada = await generada("jpeg", 900, 600, true);
    expect((await sharp(Buffer.from(entrada)).metadata()).exif).toBeDefined();
    const meta = await sharp(await fotoPerfilComoWebp(entrada)).metadata();
    expect(meta.exif).toBeUndefined();
    expect(meta.icc).toBeUndefined();
  });

  it("decide por el contenido, no por lo que diga el nombre", async () => {
    expect(await problema(fotoPerfilComoWebp(new TextEncoder().encode("foto.jpg")))).toBe("tipo");
    expect(
      await problema(fotoPerfilComoWebp(new TextEncoder().encode('<svg xmlns="x"></svg>'))),
    ).toBe("tipo");
    const gif = new Uint8Array(
      await sharp(await generada("png"))
        .gif()
        .toBuffer(),
    );
    expect(await problema(fotoPerfilComoWebp(gif))).toBe("tipo");
  });

  it("una firma de JPEG con basura dentro no pasa", async () => {
    const falsa = new Uint8Array(2048);
    falsa.set([0xff, 0xd8, 0xff, 0xe0]);
    expect(await problema(fotoPerfilComoWebp(falsa))).toBe("ilegible");
  });

  it("rechaza lo vacío, lo muy pequeño y lo que pesa de más", async () => {
    expect(await problema(fotoPerfilComoWebp(new Uint8Array()))).toBe("ilegible");
    expect(await problema(fotoPerfilComoWebp(await generada("png", 60, 60)))).toBe("pequena");
    const enorme = new Uint8Array(BYTES_MAXIMOS_ENVIO_FOTO + 1);
    enorme.set([0xff, 0xd8, 0xff]);
    expect(await problema(fotoPerfilComoWebp(enorme))).toBe("grande");
  });
});

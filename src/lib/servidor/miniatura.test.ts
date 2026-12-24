import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { BYTES_MINIATURA, hacerMiniatura } from "./miniatura";

const lisa = (width: number, height: number, background = "#336699") =>
  sharp({ create: { width, height, channels: 3, background } });
/** Lo que menos se comprime: ruido puro. */
const ruido = (width: number, height: number) =>
  sharp({
    create: {
      width,
      height,
      channels: 3,
      background: "#808080",
      noise: { type: "gaussian", mean: 128, sigma: 60 },
    },
  });

describe("hacerMiniatura", () => {
  it("320 px de lado mayor, WebP, y nunca pasa de 14 KB", async () => {
    const mini = await hacerMiniatura(await ruido(1600, 1200).jpeg().toBuffer());
    const meta = await sharp(mini!).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["webp", 320, 240]);
    expect(mini!.length).toBeLessThanOrEqual(BYTES_MINIATURA);
  });

  it("queda derecha según el EXIF y sin metadatos", async () => {
    // Orientación 6: guardada acostada, se ve de pie. La franja roja de la izquierda sube.
    const original = await lisa(800, 600, "#ffffff")
      .composite([{ input: await lisa(100, 600, "#ff0000").png().toBuffer(), left: 0, top: 0 }])
      .withExif({ IFD0: { Make: "PRUEBA", ImageDescription: "Dato de prueba" } })
      .withMetadata({ orientation: 6 })
      .jpeg({ quality: 95 })
      .toBuffer();
    expect((await sharp(original).metadata()).orientation).toBe(6);
    const mini = await hacerMiniatura(original);
    const meta = await sharp(mini!).metadata();
    expect([meta.width, meta.height]).toEqual([240, 320]);
    expect([meta.exif, meta.icc, meta.xmp, meta.iptc, meta.orientation]).toEqual(
      Array(5).fill(undefined),
    );
    const { data, info } = await sharp(mini!).raw().toBuffer({ resolveWithObject: true });
    const pixel = (x: number, y: number) => [
      ...data.subarray((y * info.width + x) * info.channels).subarray(0, 3),
    ];
    expect(pixel(120, 10)[1]).toBeLessThan(80); // arriba, rojo
    expect(pixel(120, 300)[1]).toBeGreaterThan(200); // abajo, blanco
  });

  it("una foto chica no se agranda", async () => {
    const mini = await hacerMiniatura(await lisa(120, 90).png().toBuffer());
    expect((await sharp(mini!).metadata()).width).toBe(120);
  });

  it("dañada, cortada, vacía o enorme: no hay miniatura, y no truena", async () => {
    const buena = await ruido(900, 700).jpeg().toBuffer();
    expect(await hacerMiniatura(buena.subarray(0, buena.length / 2))).toBeNull();
    expect(await hacerMiniatura(Buffer.from("no es una imagen"))).toBeNull();
    expect(await hacerMiniatura(new Uint8Array())).toBeNull();
    // Pesa poco y al abrirse ocuparía 81 megapíxeles.
    expect(await hacerMiniatura(await lisa(9000, 9000).png().toBuffer())).toBeNull();
  });
});

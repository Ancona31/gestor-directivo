import { resolveObjectURL } from "node:buffer";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dimensionesJpeg, orientacionExif, transformacionOrientacion } from "./orientacion";
import { TRABAJOS } from "./procesar-foto";

/**
 * La misma foto por los dos caminos (el taller y el hilo principal) con un lienzo de mentira que sí
 * pinta y sí codifica JPEG (sharp): se comprueban los píxeles, no que se haya llamado algo.
 */
interface Pixeles {
  width: number;
  height: number;
  datos: Uint8ClampedArray;
}
const decodificadas = { ahora: 0, juntas: 0, total: 0 };

/** Lo que hace un navegador de hoy: entrega la foto girada según su etiqueta. */
async function decodificar(b: Blob, girar = true): Promise<Pixeles> {
  const s = sharp(Buffer.from(await b.arrayBuffer()));
  const { data, info } = await (girar ? s.rotate() : s)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  decodificadas.total += 1;
  decodificadas.ahora += 1;
  decodificadas.juntas = Math.max(decodificadas.juntas, decodificadas.ahora);
  return { width: info.width, height: info.height, datos: new Uint8ClampedArray(data) };
}

class LienzoFalso {
  datos: Uint8ClampedArray = new Uint8ClampedArray();
  constructor(
    public width = 0,
    public height = 0,
  ) {}
  getContext() {
    let m = [1, 0, 0, 1, 0, 0];
    const asegurar = () => {
      if (this.datos.length !== this.width * this.height * 4)
        this.datos = new Uint8ClampedArray(this.width * this.height * 4);
    };
    return {
      save: () => undefined,
      restore: () => (m = [1, 0, 0, 1, 0, 0]),
      setTransform: (...n: number[]) => (m = n),
      drawImage: (o: Pixeles, ...n: number[]) => {
        asegurar();
        const [sx, sy, sw, sh, dx, dy, dw, dh] =
          n.length === 8 ? n : [0, 0, o.width, o.height, n[0], n[1], n[2], n[3]];
        const det = m[0] * m[3] - m[1] * m[2];
        for (let y = 0; y < this.height; y++)
          for (let x = 0; x < this.width; x++) {
            const [a, b] = [x + 0.5 - m[4], y + 0.5 - m[5]];
            const u = ((m[3] * a - m[2] * b) / det - dx) / dw;
            const v = ((m[0] * b - m[1] * a) / det - dy) / dh;
            if (u < 0 || v < 0 || u >= 1 || v >= 1) continue;
            const k = (Math.floor(sy + v * sh) * o.width + Math.floor(sx + u * sw)) * 4;
            this.datos.set(o.datos.subarray(k, k + 4), (y * this.width + x) * 4);
          }
      },
      getImageData: () => ({ width: this.width, height: this.height, data: this.datos }),
      putImageData: (d: { data: Uint8ClampedArray }) => (this.datos = d.data),
    };
  }
  async jpeg(quality: number) {
    codificadas.push(quality);
    const jpeg = await sharp(Buffer.from(this.datos), {
      raw: { width: this.width, height: this.height, channels: 4 },
    })
      .jpeg({ quality: Math.round(quality * 100) })
      .toBuffer();
    return new Blob([new Uint8Array(jpeg)], { type: "image/jpeg" });
  }
}
/** El del taller y el de la página guardan distinto. */
class OffscreenFalso extends LienzoFalso {
  convertToBlob({ quality }: { quality: number }) {
    return this.jpeg(quality);
  }
}
class CanvasFalso extends LienzoFalso {
  toBlob(r: (b: Blob) => void, _tipo: string, quality: number) {
    void this.jpeg(quality).then(r);
  }
}

let codificadas: number[] = [];
let imgGira = true;

const CAMINOS = {
  taller: () => {
    vi.stubGlobal("OffscreenCanvas", OffscreenFalso);
    vi.stubGlobal("createImageBitmap", async (b: Blob) => ({
      ...(await decodificar(b)),
      close: () => (decodificadas.ahora -= 1),
    }));
  },
  "hilo principal": () => {
    vi.stubGlobal("document", { createElement: () => new CanvasFalso() });
    vi.stubGlobal(
      "Image",
      class implements Pixeles {
        src = "";
        width = 0;
        height = 0;
        datos: Uint8ClampedArray = new Uint8ClampedArray();
        async decode() {
          Object.assign(this, await decodificar(resolveObjectURL(this.src) as Blob, imgGira));
          decodificadas.ahora -= 1;
        }
        get naturalWidth() {
          return this.width;
        }
        get naturalHeight() {
          return this.height;
        }
      },
    );
  },
};

const [ANCHO, ALTO] = [240, 160];
const COLORES = { no: [220, 30, 30], ne: [30, 200, 30], so: [30, 30, 220], se: [230, 220, 30] };

/** La foto como se debe ver: cada cuadrante de un color. */
async function comoSeVe(): Promise<Pixeles> {
  const datos = new Uint8ClampedArray(ANCHO * ALTO * 4);
  for (let y = 0; y < ALTO; y++)
    for (let x = 0; x < ANCHO; x++) {
      const c = COLORES[`${y < ALTO / 2 ? "n" : "s"}${x < ANCHO / 2 ? "o" : "e"}` as "no"];
      datos.set([...c, 255], (y * ANCHO + x) * 4);
    }
  return { width: ANCHO, height: ALTO, datos };
}

/** Como la guarda la cámara: los píxeles sin girar, la etiqueta que dice cómo, y dónde se tomó. */
async function deCamara(orientacion: number): Promise<Blob> {
  const vista = await comoSeVe();
  const [w, h] = orientacion >= 5 ? [ALTO, ANCHO] : [ANCHO, ALTO];
  const m = transformacionOrientacion(orientacion, w, h);
  const datos = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const X = Math.floor(m[0] * (x + 0.5) + m[2] * (y + 0.5) + m[4]);
      const Y = Math.floor(m[1] * (x + 0.5) + m[3] * (y + 0.5) + m[5]);
      const k = (Y * ANCHO + X) * 4;
      datos.set(vista.datos.subarray(k, k + 3), (y * w + x) * 3);
    }
  const jpeg = await sharp(datos, { raw: { width: w, height: h, channels: 3 } })
    .jpeg({ quality: 95 })
    .withExif({ IFD0: { Model: "TelefonoFicticio" }, IFD3: { GPSLatitudeRef: "N" } })
    .withMetadata({ orientation: orientacion })
    .toBuffer();
  return new Blob([new Uint8Array(jpeg)], { type: "image/jpeg" });
}

async function revisar(b: Blob, ancho: number, alto: number) {
  const bytes = new Uint8Array(await b.arrayBuffer());
  expect(dimensionesJpeg(bytes)).toMatchObject({ ancho, alto });
  expect(orientacionExif(bytes)).toBe(1);
  expect((await sharp(bytes).metadata()).exif).toBeUndefined();
  expect(Buffer.from(bytes).includes("TelefonoFicticio")).toBe(false);
  const { datos } = await decodificar(b, false);
  decodificadas.ahora -= 1;
  for (const [donde, color] of Object.entries(COLORES)) {
    const x = Math.floor(ancho * (donde[1] === "o" ? 0.25 : 0.75));
    const y = Math.floor(alto * (donde[0] === "n" ? 0.25 : 0.75));
    const k = (y * ancho + x) * 4;
    color.forEach((c, i) => expect(Math.abs(datos[k + i] - c), donde).toBeLessThan(12));
  }
}

beforeEach(() => {
  codificadas = [];
  imgGira = true;
  Object.assign(decodificadas, { ahora: 0, juntas: 0, total: 0 });
});
afterEach(() => vi.unstubAllGlobals());

describe.each(Object.entries(CAMINOS))("comprimir en el %s", (nombre, preparar) => {
  it("reduce, deja la foto derecha en sus píxeles y le quita los metadatos (las 8 orientaciones)", async () => {
    preparar();
    for (let o = 1; o <= 8; o++) {
      const foto = await deCamara(o);
      expect(orientacionExif(new Uint8Array(await foto.arrayBuffer()))).toBe(o);
      await revisar(await TRABAJOS.comprimir(foto, 120, { calidad: 0.8 }), 120, 80);
    }
    expect(decodificadas.ahora).toBe(0);
  });

  it("nunca agranda", async () => {
    preparar();
    await revisar(await TRABAJOS.comprimir(await deCamara(6), 2000, "estudio"), ANCHO, ALTO);
    expect(codificadas).toEqual([0.82]);
  });

  it("el estudio que pesa de más se lee una sola vez aunque baje de calidad y de tamaño", async () => {
    preparar();
    const ruido = await sharp({
      create: {
        width: 2400,
        height: 1800,
        channels: 3,
        background: "#777",
        noise: { type: "gaussian", mean: 128, sigma: 60 },
      },
    })
      .jpeg({ quality: 90 })
      .toBuffer();
    const antes = decodificadas.total;
    const b = await TRABAJOS.comprimir(new Blob([new Uint8Array(ruido)]), 2000, "estudio");
    expect(decodificadas.total - antes).toBe(1);
    expect(codificadas).toEqual([0.82, 0.74, 0.66, 0.7, 0.62]);
    expect(dimensionesJpeg(new Uint8Array(await b.arrayBuffer()))).toMatchObject({
      ancho: 1600,
      alto: 1200,
    });
  }, 30_000);

  it("el recorte se puede guardar ya comprimido: una sola compresión", async () => {
    preparar();
    vi.stubGlobal(
      "ImageData",
      class {
        constructor(
          readonly data: Uint8ClampedArray,
          readonly width: number,
          readonly height: number,
        ) {}
      },
    );
    const foto = await deCamara(nombre === "taller" ? 8 : 6);
    const toda = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ] as const;
    await revisar(await TRABAJOS.recortarHoja(foto, [...toda], 120, { calidad: 0.72 }), 120, 80);
    const marco = { x: 0, y: 0, ancho: ANCHO, alto: ALTO };
    await revisar(
      await TRABAJOS.recortarRecto(foto, marco, { ancho: ANCHO, alto: ALTO }, 120, "estudio"),
      120,
      80,
    );
    expect(codificadas).toEqual([0.72, 0.82]);
    expect(decodificadas.ahora).toBe(0);
  });
});

it("si el <img> de este navegador no gira la foto, se gira aquí", async () => {
  CAMINOS["hilo principal"]();
  imgGira = false;
  for (const o of [5, 6, 7, 8])
    await revisar(await TRABAJOS.comprimir(await deCamara(o), 120, { calidad: 0.8 }), 120, 80);
});

it("lo que no es JPEG ni PNG sin EXIF no lo hace el taller: va al <img>, como siempre", async () => {
  CAMINOS.taller();
  const webp = await sharp({ create: { width: 9, height: 9, channels: 3, background: "red" } })
    .webp()
    .toBuffer();
  await expect(TRABAJOS.comprimir(new Blob([new Uint8Array(webp)]), 9, "estudio")).rejects.toThrow(
    "No se pudo leer",
  );
});

import { describe, expect, it } from "vitest";
import {
  dimensionesOrientadas,
  orientacionExif,
  orientacionPendiente,
  transformacionOrientacion,
} from "./orientacion";

/** Cabecera JPEG mínima: SOI + APP1 Exif (TIFF con IFD0 de una entrada Orientation) + SOF0. */
function jpegConOrientacion(orientacion: number | null, intel = true, ancho = 400, alto = 300) {
  const u16 = (n: number) => (intel ? [n & 0xff, n >> 8] : [n >> 8, n & 0xff]);
  const u32 = (n: number) =>
    intel
      ? [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, n >>> 24]
      : [n >>> 24, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
  const partes: number[] = [0xff, 0xd8];
  if (orientacion !== null) {
    const tiff = [
      ...(intel ? [0x49, 0x49] : [0x4d, 0x4d]),
      ...u16(42),
      ...u32(8),
      ...u16(1),
      ...u16(0x0112),
      ...u16(3),
      ...u32(1),
      ...u16(orientacion),
      0,
      0,
      ...u32(0),
    ];
    const datos = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
    const largo = datos.length + 2;
    partes.push(0xff, 0xe1, largo >> 8, largo & 0xff, ...datos);
  }
  partes.push(0xff, 0xc0, 0, 17, 8, alto >> 8, alto & 0xff, ancho >> 8, ancho & 0xff, 3);
  partes.push(...new Array(9).fill(0), 0xff, 0xd9);
  return new Uint8Array(partes);
}

/** Aplica la matriz a un punto. */
function aplicar(m: number[], x: number, y: number) {
  const [a, b, c, d, e, f] = m;
  return [a * x + c * y + e, b * x + d * y + f];
}

describe("orientacionExif", () => {
  it("lee la etiqueta en orden Intel y Motorola", () => {
    for (const o of [1, 2, 3, 4, 5, 6, 7, 8]) {
      expect(orientacionExif(jpegConOrientacion(o, true))).toBe(o);
      expect(orientacionExif(jpegConOrientacion(o, false))).toBe(o);
    }
  });
  it("sin EXIF, con valor fuera de rango o si no es JPEG: 1", () => {
    expect(orientacionExif(jpegConOrientacion(null))).toBe(1);
    expect(orientacionExif(jpegConOrientacion(9))).toBe(1);
    expect(orientacionExif(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe(1);
    expect(orientacionExif(new Uint8Array([0xff, 0xd8, 0xff]))).toBe(1);
  });
});

describe("transformacionOrientacion", () => {
  // Esquinas de los píxeles guardados (400 × 300) y adónde deben ir en la foto orientada.
  const W = 400;
  const H = 300;
  const casos: Record<number, { arribaIzq: number[]; arribaDer: number[] }> = {
    1: { arribaIzq: [0, 0], arribaDer: [W, 0] },
    2: { arribaIzq: [W, 0], arribaDer: [0, 0] },
    3: { arribaIzq: [W, H], arribaDer: [0, H] },
    4: { arribaIzq: [0, H], arribaDer: [W, H] },
    5: { arribaIzq: [0, 0], arribaDer: [0, W] },
    // 6 (la foto vertical de la cámara trasera): lo de arriba a la izquierda va arriba a la
    // derecha. En espejo (el defecto) iría arriba a la izquierda.
    6: { arribaIzq: [H, 0], arribaDer: [H, W] },
    7: { arribaIzq: [H, W], arribaDer: [H, 0] },
    8: { arribaIzq: [0, W], arribaDer: [0, 0] },
  };
  for (const [o, esperado] of Object.entries(casos)) {
    it(`orientación ${o}`, () => {
      const m = transformacionOrientacion(Number(o), W, H);
      expect(aplicar(m, 0, 0)).toEqual(esperado.arribaIzq);
      expect(aplicar(m, W, 0)).toEqual(esperado.arribaDer);
      const { ancho, alto } = dimensionesOrientadas(W, H, Number(o));
      // Las cuatro esquinas caen dentro del lienzo orientado.
      for (const [x, y] of [
        [0, 0],
        [W, 0],
        [0, H],
        [W, H],
      ]) {
        const [px, py] = aplicar(m, x, y);
        expect(px).toBeGreaterThanOrEqual(0);
        expect(px).toBeLessThanOrEqual(ancho);
        expect(py).toBeGreaterThanOrEqual(0);
        expect(py).toBeLessThanOrEqual(alto);
      }
    });
  }
  it("6 nunca es un espejo: el determinante es +1 (giro), el de 2/4/5/7 es −1", () => {
    const det = (o: number) => {
      const [a, b, c, d] = transformacionOrientacion(o, W, H);
      return a * d - b * c;
    };
    expect([1, 3, 6, 8].map(det)).toEqual([1, 1, 1, 1]);
    expect([2, 4, 5, 7].map(det)).toEqual([-1, -1, -1, -1]);
  });
});

describe("orientacionPendiente", () => {
  const guardada = { ancho: 4032, alto: 3024 };
  it("si el navegador ya giró la foto (medidas intercambiadas), no se gira otra vez", () => {
    expect(orientacionPendiente(6, guardada, { ancho: 3024, alto: 4032 })).toBe(1);
  });
  it("si la entregó sin girar, se aplica la etiqueta", () => {
    expect(orientacionPendiente(6, guardada, { ancho: 4032, alto: 3024 })).toBe(6);
    expect(orientacionPendiente(8, guardada, { ancho: 4032, alto: 3024 })).toBe(8);
  });
  it("sin giro de 90°, foto cuadrada o sin medidas: nada pendiente", () => {
    expect(orientacionPendiente(3, guardada, guardada)).toBe(1);
    expect(orientacionPendiente(6, { ancho: 10, alto: 10 }, { ancho: 10, alto: 10 })).toBe(1);
    expect(orientacionPendiente(6, null, guardada)).toBe(1);
  });
});

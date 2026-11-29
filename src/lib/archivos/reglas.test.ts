import { describe, expect, it } from "vitest";
import {
  byteaDeHex,
  bytesMaximosAdjunto,
  dimensionesReducidas,
  OBJETIVO_ESTUDIO,
  siguienteIntentoEstudio,
  hexDeBytes,
  LADO_MAXIMO_FOTO,
  segundosDeLectura,
  SEGUNDOS_URL_LECTURA,
} from "./reglas";

describe("dimensionesReducidas", () => {
  it("reduce el lado mayor y conserva la proporción", () => {
    // Foto típica de celular de 12 MP (4032 × 3024), vertical y horizontal.
    expect(dimensionesReducidas(4032, 3024)).toEqual({ ancho: LADO_MAXIMO_FOTO, alto: 1200 });
    expect(dimensionesReducidas(3024, 4032)).toEqual({ ancho: 1200, alto: LADO_MAXIMO_FOTO });
  });

  it("nunca agranda", () => {
    expect(dimensionesReducidas(800, 600)).toEqual({ ancho: 800, alto: 600 });
    expect(dimensionesReducidas(1600, 1600)).toEqual({ ancho: 1600, alto: 1600 });
  });

  it("no deja lados de cero en imágenes muy alargadas", () => {
    expect(dimensionesReducidas(10000, 1, 1000)).toEqual({ ancho: 1000, alto: 1 });
  });

  it("rechaza dimensiones inválidas", () => {
    expect(() => dimensionesReducidas(0, 10)).toThrow();
    expect(() => dimensionesReducidas(10, Number.NaN)).toThrow();
    expect(() => dimensionesReducidas(10, 10, 0)).toThrow();
  });
});

describe("segundosDeLectura", () => {
  it("acota la vida de la URL firmada", () => {
    expect(segundosDeLectura()).toBe(SEGUNDOS_URL_LECTURA);
    expect(segundosDeLectura(1)).toBe(10);
    expect(segundosDeLectura(86400)).toBe(300);
    expect(segundosDeLectura(45.4)).toBe(45);
    expect(segundosDeLectura(Number.NaN)).toBe(SEGUNDOS_URL_LECTURA);
  });
});

describe("hexDeBytes y byteaDeHex", () => {
  it("convierte bytes a hex y a literal bytea", () => {
    expect(hexDeBytes(new Uint8Array([0, 15, 255]))).toBe("000fff");
    expect(hexDeBytes(new Uint8Array([1, 2]).buffer)).toBe("0102");
    const hex = "a".repeat(64);
    expect(byteaDeHex(hex)).toBe(`\\x${hex}`);
  });

  it("solo acepta un SHA-256 en hex", () => {
    expect(() => byteaDeHex("abc")).toThrow();
    expect(() => byteaDeHex("A".repeat(64))).toThrow();
  });
});

describe("estudio: objetivo de compresión (ronda 3)", () => {
  it("topes iguales a la base (app.limite_bytes_tipo_archivo, 077)", () => {
    expect(bytesMaximosAdjunto("estudio")).toBe(3145728);
    expect(bytesMaximosAdjunto("documento")).toBe(10485760);
  });
  it("ya ligera: no reintenta", () => {
    expect(siguienteIntentoEstudio({ ladoMaximo: 2000, calidad: 0.82 }, 400 * 1024)).toBeNull();
  });
  it("pesada: baja la calidad hasta 0.6, luego el lado a 1600, y se detiene", () => {
    const pasos: { ladoMaximo: number; calidad: number }[] = [];
    let i: { ladoMaximo: number; calidad: number } | null = {
      ladoMaximo: OBJETIVO_ESTUDIO.ladoMaximo,
      calidad: OBJETIVO_ESTUDIO.calidadInicial,
    };
    while (i) {
      pasos.push(i);
      i = siguienteIntentoEstudio(i, 900 * 1024);
    }
    expect(pasos).toEqual([
      { ladoMaximo: 2000, calidad: 0.82 },
      { ladoMaximo: 2000, calidad: 0.74 },
      { ladoMaximo: 2000, calidad: 0.66 },
      { ladoMaximo: 1600, calidad: 0.7 },
      { ladoMaximo: 1600, calidad: 0.62 },
    ]);
  });
});

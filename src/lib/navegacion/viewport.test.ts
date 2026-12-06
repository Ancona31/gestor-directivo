import { describe, expect, it } from "vitest";
import {
  anclajeAplica,
  contenidoAlterno,
  desfaseDelViewport,
  type MedidaViewport,
} from "./viewport";

const base: MedidaViewport = {
  centinela: 844,
  altoVisible: 844,
  desplazamientoVisible: 0,
  escala: 1,
  escribiendo: false,
};

describe("desfaseDelViewport", () => {
  it("cero cuando el fondo fijo coincide con el fondo visible", () => {
    expect(desfaseDelViewport(base)).toBe(0);
    expect(desfaseDelViewport({ ...base, centinela: 843 })).toBe(0);
  });

  it("detecta el alto viejo tras girar (fijos anclados a media pantalla)", () => {
    // Vertical 390×844 con el viewport de diseño todavía en el alto horizontal (390).
    expect(desfaseDelViewport({ ...base, centinela: 390 })).toBe(454);
    // Y al revés: horizontal con el alto vertical (el fijo queda fuera de la pantalla).
    expect(desfaseDelViewport({ ...base, centinela: 844, altoVisible: 390 })).toBe(-454);
  });

  it("no compara con zoom ni con el teclado en pantalla", () => {
    expect(desfaseDelViewport({ ...base, centinela: 390, escala: 1.5 })).toBe(0);
    expect(desfaseDelViewport({ ...base, altoVisible: 500, escribiendo: true })).toBe(0);
  });

  it("toma en cuenta el desplazamiento de lo visible", () => {
    expect(desfaseDelViewport({ ...base, altoVisible: 800, desplazamientoVisible: 44 })).toBe(0);
  });

  it("ignora medidas no numéricas", () => {
    expect(desfaseDelViewport({ ...base, centinela: Number.NaN })).toBe(0);
  });
});

describe("contenidoAlterno", () => {
  it("alterna entre la forma original y la variante sin efecto", () => {
    const c = "width=device-width, initial-scale=1, viewport-fit=cover";
    const v = contenidoAlterno(c);
    expect(v).not.toBe(c);
    expect(v.startsWith(c)).toBe(true);
    expect(contenidoAlterno(v)).toBe(c);
  });
});

describe("anclajeAplica", () => {
  const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15";
  const ipad = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15";
  it("solo en la app instalada de iPhone o iPad", () => {
    expect(anclajeAplica({ agente: iphone, puntosTactiles: 5, instalada: true })).toBe(true);
    expect(anclajeAplica({ agente: ipad, puntosTactiles: 5, instalada: true })).toBe(true);
    expect(anclajeAplica({ agente: iphone, puntosTactiles: 5, instalada: false })).toBe(false);
    expect(anclajeAplica({ agente: ipad, puntosTactiles: 0, instalada: true })).toBe(false);
    expect(
      anclajeAplica({
        agente: "Mozilla/5.0 (Linux; Android 14)",
        puntosTactiles: 5,
        instalada: true,
      }),
    ).toBe(false);
  });
});

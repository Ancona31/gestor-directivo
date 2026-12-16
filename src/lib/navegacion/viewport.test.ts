import { describe, expect, it } from "vitest";
import {
  anclajeAplica,
  contenidoAlterno,
  desfaseDelViewport,
  desfaseEstable,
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

  it("no se fía de lo visible movido sin zoom ni teclado (rebote)", () => {
    expect(desfaseDelViewport({ ...base, altoVisible: 800, desplazamientoVisible: 44 })).toBe(null);
    expect(desfaseDelViewport({ ...base, centinela: 700, desplazamientoVisible: -120 })).toBe(null);
  });

  it("no mide mientras la página rebota arriba o abajo", () => {
    const pagina = { desplazamientoMaximo: 1200 };
    expect(desfaseDelViewport({ ...base, ...pagina, centinela: 600, desplazamiento: -80 })).toBe(
      null,
    );
    expect(desfaseDelViewport({ ...base, ...pagina, centinela: 600, desplazamiento: 1290 })).toBe(
      null,
    );
    // Dentro de sus límites, sí.
    expect(desfaseDelViewport({ ...base, ...pagina, centinela: 390, desplazamiento: 1200 })).toBe(
      454,
    );
  });

  it("descarta desfases absurdos", () => {
    expect(desfaseDelViewport({ ...base, centinela: -10 })).toBe(null);
    expect(desfaseDelViewport({ ...base, centinela: 2600 })).toBe(null);
  });

  it("ignora medidas no numéricas", () => {
    expect(desfaseDelViewport({ ...base, centinela: Number.NaN })).toBe(0);
  });
});

describe("desfaseEstable", () => {
  it("solo vale si dos medidas seguidas son fiables y casi iguales", () => {
    expect(desfaseEstable(454, 454)).toBe(454);
    expect(desfaseEstable(453, 454)).toBe(454);
    expect(desfaseEstable(0, 0)).toBe(0);
    expect(desfaseEstable(120, 60)).toBe(null);
    expect(desfaseEstable(null, 0)).toBe(null);
    expect(desfaseEstable(454, null)).toBe(null);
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

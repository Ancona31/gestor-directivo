import { describe, expect, it } from "vitest";
import {
  COLOR_APOYO,
  colorDe,
  colorLibre,
  coloresSinChoque,
  esColor,
  PALETA_SERVICIOS,
  TOTAL_COLORES,
} from "./colores";

describe("paleta", () => {
  it("doce colores distintos, en claro y oscuro", () => {
    expect(TOTAL_COLORES).toBe(12);
    expect(new Set(PALETA_SERVICIOS.map((c) => c.claro)).size).toBe(12);
    expect(new Set(PALETA_SERVICIOS.map((c) => c.oscuro)).size).toBe(12);
    expect(esColor(0) && esColor(11)).toBe(true);
    expect(esColor(12) || esColor(-1) || esColor(1.5)).toBe(false);
  });

  it("el que solo asiste va en gris", () => {
    expect(colorDe({ color: 3, opera: true })).toBe(PALETA_SERVICIOS[3]);
    expect(colorDe({ color: 3, opera: false })).toBe(COLOR_APOYO);
  });
});

describe("colorLibre (espejo de app.color_libre)", () => {
  // Siembra de fábrica: 15 que operan reparten 0–11 y repiten 0, 1, 2.
  const fabrica = Array.from({ length: 15 }, (_, i) => ({ color: i % 12, opera: true }));

  it("el menos usado; empate, el menor", () => {
    expect(colorLibre([])).toBe(0);
    expect(colorLibre(fabrica)).toBe(3);
    expect(colorLibre([...fabrica, { color: 3, opera: true }])).toBe(4);
  });

  it("no cuentan los quitados ni los de apoyo", () => {
    expect(
      colorLibre([
        { color: 0, opera: true, quitado: true },
        { color: 1, opera: false },
      ]),
    ).toBe(0);
  });
});

describe("coloresSinChoque", () => {
  it("cada uno conserva el suyo si nadie más lo tiene", () => {
    const m = coloresSinChoque([
      { id: "a", color: 0 },
      { id: "b", color: 5 },
    ]);
    expect([...m.entries()]).toEqual([
      ["a", 0],
      ["b", 5],
    ]);
  });

  it("los que comparten sala ese día nunca repiten (hasta 12)", () => {
    const m = coloresSinChoque([
      { id: "ort", color: 0 },
      { id: "onc", color: 0 },
      { id: "cpx", color: 1 },
      { id: "x", color: 11 },
      { id: "y", color: 11 },
    ]);
    expect(m.get("ort")).toBe(0);
    expect(m.get("onc")).toBe(1);
    expect(m.get("cpx")).toBe(2);
    expect(m.get("y")).toBe(3); // da la vuelta: 11 ocupado → 0, 1, 2 ocupados → 3
    expect(new Set(m.values()).size).toBe(5);
    const doce = coloresSinChoque(
      Array.from({ length: 12 }, (_, i) => ({ id: `s${i}`, color: 4 })),
    );
    expect(new Set(doce.values()).size).toBe(12);
  });
});

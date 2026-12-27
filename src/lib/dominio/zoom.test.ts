import { describe, expect, it } from "vitest";
import {
  cajaContenida,
  dentroDe,
  escalarHacia,
  limitesDe,
  pasoDeZoom,
  SIN_ZOOM,
  unirLimites,
} from "./zoom";

const VISTA = { ancho: 400, alto: 600 };

describe("cajaContenida", () => {
  it("centra la foto y respeta su proporción", () => {
    const caja = cajaContenida({ x: 0, y: 0, ...VISTA }, { ancho: 2000, alto: 1000 });
    expect(caja).toEqual({ x: 0, y: 200, ancho: 400, alto: 200 });
  });
  it("sin medidas todavía, usa el elemento", () => {
    const elemento = { x: 0, y: 0, ...VISTA };
    expect(cajaContenida(elemento, { ancho: 0, alto: 0 })).toEqual(elemento);
  });
});

describe("límites", () => {
  const caja = { x: 0, y: 200, ancho: 400, alto: 200 };
  it("sin ampliar solo hay un lugar: el suyo", () => {
    expect(dentroDe({ escala: 1, x: 90, y: -40 }, limitesDe(VISTA, caja, 1))).toEqual(SIN_ZOOM);
  });
  it("ampliada llega a cada orilla y no se pasa", () => {
    const l = limitesDe(VISTA, caja, 4);
    expect(l.x).toEqual([-1200, 0]);
    // Alto visto 800 > 600: arriba 200·4 = 800, abajo (200 + 200)·4 − 600 = 1000.
    expect(l.y).toEqual([-1000, -800]);
  });
  it("si a lo alto todavía cabe, se queda centrada a lo alto", () => {
    const l = limitesDe(VISTA, caja, 2);
    expect(l.y[0]).toBe(l.y[1]);
    expect(caja.y * 2 + l.y[0]).toBe(100);
  });
  it("dos fotos juntas alcanzan las orillas de las dos", () => {
    const u = unirLimites([
      { x: [-10, 0], y: [-5, 5] },
      { x: [-30, -2], y: [1, 9] },
    ]);
    expect(u).toEqual({ x: [-30, 0], y: [-5, 9] });
  });
});

describe("escalarHacia", () => {
  it("deja quieto el punto que se señala", () => {
    const p = { x: 120, y: 300 };
    const antes = { escala: 1.5, x: -40, y: -90 };
    const e = escalarHacia(antes, 3, p);
    const enFoto = (d: typeof antes) => ({ x: (p.x - d.x) / d.escala, y: (p.y - d.y) / d.escala });
    expect(enFoto(e).x).toBeCloseTo(enFoto(antes).x);
    expect(enFoto(e).y).toBeCloseTo(enFoto(antes).y);
  });
});

describe("pasoDeZoom", () => {
  it("sube y baja por escalones, sin salirse", () => {
    expect([1, 1.5, 1.7, 3, 4].map((e) => pasoDeZoom(e, 1))).toEqual([1.5, 2, 2, 4, 4]);
    expect([4, 2.5, 1.5, 1].map((e) => pasoDeZoom(e, -1))).toEqual([3, 2, 1, 1]);
  });
});

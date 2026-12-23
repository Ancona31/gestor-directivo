import { describe, expect, it } from "vitest";
import { avanceDeOrilla, CUADRO_MS } from "./orilla";

/** Lo recorrido en `ms` con cuadros de `cada` milisegundos. */
function recorre(porCuadro: number, cada: number, ms: number) {
  let total = 0;
  let resto = 0;
  for (let i = 0; i < Math.round(ms / cada); i++) {
    const a = avanceDeOrilla(porCuadro, cada, resto);
    expect(Number.isInteger(a.px)).toBe(true);
    total += a.px;
    resto = a.resto;
  }
  return total;
}

describe("orilla del arrastre", () => {
  it("a 60 Hz, lo de siempre: los mismos píxeles en cada cuadro", () => {
    for (const v of [1, 8, 11, 22, -18]) expect(avanceDeOrilla(v, CUADRO_MS).px).toBe(v);
    expect(recorre(11, CUADRO_MS, 1000)).toBe(660);
  });

  it("a 120, 90 y 30 Hz recorre lo mismo por segundo, también despacio y hacia atrás", () => {
    for (const hz of [120, 90, 30])
      for (const v of [1, 11, 22, -1, -18])
        expect(Math.abs(recorre(v, 1000 / hz, 1000) - v * 60)).toBeLessThanOrEqual(1);
  });

  it("un cuadro retrasado no salta: cuenta a lo más como dos", () => {
    expect(avanceDeOrilla(22, 500).px).toBe(44);
    expect(avanceDeOrilla(-18, 5000).px).toBe(-36);
  });

  it("sin tiempo o fuera de la orilla no avanza, y al salir no guarda sobrante", () => {
    expect(avanceDeOrilla(11, 0).px).toBe(0);
    expect(avanceDeOrilla(11, -5).px).toBe(0);
    expect(avanceDeOrilla(0, CUADRO_MS, 0.9)).toEqual({ px: 0, resto: 0 });
  });
});

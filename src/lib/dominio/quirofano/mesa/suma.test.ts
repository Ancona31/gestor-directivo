import { describe, expect, it } from "vitest";
import { aMinutos, HORARIO_DE_FABRICA } from "./horario";
import { cabe, quedanMin, textoQuedan } from "./suma";

const h = aMinutos(HORARIO_DE_FABRICA.matutino);
const fila = (espacio: number, duracionMin: number) => ({
  espacio,
  duracionMin,
  turnoCompleto: false,
  horaFija: false,
});

describe("regla de la suma", () => {
  it("cabe justo en el fin aprovechable", () => {
    expect(cabe(h, [], 2, { espacio: 1 }, 330)).toEqual({ cabe: true, terminaMin: 810 });
    expect(cabe(h, [], 2, { espacio: 1 }, 331).cabe).toBe(false);
  });

  it("turno completo: dur ≤ L", () => {
    expect(cabe(h, [], 2, { completo: true }, 330).cabe).toBe(true);
    expect(cabe(h, [], 2, { completo: true }, 340).cabe).toBe(false);
  });

  it("quedan", () => {
    expect(quedanMin(h, [fila(1, 60), fila(2, 90)])).toBe(180);
    expect(quedanMin(h, [fila(1, 400)])).toBe(0);
    expect(textoQuedan(150)).toBe("2 h 30");
    expect(textoQuedan(180)).toBe("3 h");
    expect(textoQuedan(45)).toBe("45 min");
    expect(textoQuedan(65)).toBe("1 h 05");
  });
});

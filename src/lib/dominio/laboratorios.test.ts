import { describe, expect, it } from "vitest";
import { estanciaProlongada, fueraDeCorte, sangradoSugiereHb } from "./laboratorios";

describe("cortes de laboratorio", () => {
  it("Hb menor de 10 (10 exacto no)", () => {
    expect(fueraDeCorte("hb", 9.9)).toBe(true);
    expect(fueraDeCorte("hb", 10)).toBe(false);
  });

  it("TP mayor de 15 s; un TP bajo no es problema", () => {
    expect(fueraDeCorte("tp", 15.1)).toBe(true);
    expect(fueraDeCorte("tp", 15)).toBe(false);
    expect(fueraDeCorte("tp", 9)).toBe(false);
  });

  it("plaquetas menores de 150,000; glucosa en rojo menor de 60 o mayor de 190 (0711)", () => {
    expect(fueraDeCorte("plaquetas", 149_999)).toBe(true);
    expect(fueraDeCorte("plaquetas", 150_000)).toBe(false);
    expect(fueraDeCorte("glucosa", 191)).toBe(true);
    expect(fueraDeCorte("glucosa", 190)).toBe(false);
    expect(fueraDeCorte("glucosa", 60)).toBe(false);
    expect(fueraDeCorte("glucosa", 59)).toBe(true);
  });

  it("TSH sin corte definido nunca se marca", () => {
    expect(fueraDeCorte("tsh", 50)).toBe(false);
  });

  it("estancia prolongada y sangrado que sugiere Hb", () => {
    expect(estanciaProlongada(7)).toBe(false);
    expect(estanciaProlongada(8)).toBe(true);
    expect(sangradoSugiereHb(100)).toBe(false);
    expect(sangradoSugiereHb(101)).toBe(true);
  });
});

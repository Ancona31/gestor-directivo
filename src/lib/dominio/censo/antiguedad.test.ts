import { describe, expect, it } from "vitest";
import { cuantoTardo, duracionCorta, fechaHoraMerida, haceCuanto } from "./antiguedad";

const base = "2026-11-30T12:00:00Z";
const mas = (ms: number) => new Date(Date.parse(base) + ms).toISOString();
const MIN = 60_000;
const H = 60 * MIN;

describe("antigüedad de los pendientes", () => {
  it("minutos, horas y días completos", () => {
    expect(duracionCorta(base, mas(20_000))).toBe("menos de 1 min");
    expect(duracionCorta(base, mas(MIN))).toBe("1 min");
    expect(duracionCorta(base, mas(59 * MIN + 59_000))).toBe("59 min");
    expect(duracionCorta(base, mas(H))).toBe("1 h");
    expect(duracionCorta(base, mas(23 * H + 59 * MIN))).toBe("23 h");
    expect(duracionCorta(base, mas(24 * H))).toBe("1 día");
    expect(duracionCorta(base, mas(47 * H))).toBe("1 día");
    expect(duracionCorta(base, mas(48 * H))).toBe("2 días");
    expect(duracionCorta(base, mas(50 * 24 * H))).toBe("50 días");
  });

  it("nunca negativa (relojes desfasados) y acepta Date", () => {
    expect(duracionCorta(base, mas(-5 * MIN))).toBe("menos de 1 min");
    expect(duracionCorta(new Date(base), new Date(mas(3 * H)))).toBe("3 h");
  });

  it("hace cuánto y cuánto tardó", () => {
    expect(haceCuanto(base, mas(10_000))).toBe("hace un momento");
    expect(haceCuanto(base, mas(3 * H + 10 * MIN))).toBe("hace 3 h");
    expect(haceCuanto(base, mas(26 * H))).toBe("hace 1 día");
    expect(cuantoTardo(base, mas(2 * 24 * H + 3 * H))).toBe("tardó 2 días");
  });

  it("fecha y hora exactas en Mérida (UTC−6), sin depender de la zona de la máquina", () => {
    expect(fechaHoraMerida("2026-11-30T12:00:00Z")).toBe("30 nov 2026, 06:00");
    // Cruce de medianoche: las 03:30 UTC del 1 de diciembre son las 21:30 del 30 de noviembre.
    expect(fechaHoraMerida("2026-12-01T03:30:00Z")).toBe("30 nov 2026, 21:30");
  });
});

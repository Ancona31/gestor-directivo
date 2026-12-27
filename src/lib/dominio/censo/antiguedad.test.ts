import { describe, expect, it } from "vitest";
import {
  cuantoTardo,
  duracionCorta,
  fechaHoraExactas,
  fechaHoraMerida,
  haceCuanto,
  horasSinResolver,
  pasaDelUmbral,
  textoUmbral,
  UMBRAL_ANTIGUEDAD_FABRICA,
} from "./antiguedad";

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
    expect(fechaHoraExactas("2026-12-01T06:30:00Z", "America/Tijuana")).toBe("30 nov 2026, 22:30");
  });
});

describe("pasa del umbral (alerta de pendientes antiguos)", () => {
  it("más de 72 h de fábrica; a las 72 h justas todavía no", () => {
    expect(UMBRAL_ANTIGUEDAD_FABRICA).toBe(72);
    expect(pasaDelUmbral(base, undefined, mas(72 * H))).toBe(false);
    expect(pasaDelUmbral(base, undefined, mas(72 * H + 1))).toBe(true);
    expect(pasaDelUmbral(base, 72, mas(4 * 24 * H))).toBe(true);
    expect(pasaDelUmbral(base, 72, mas(3 * H))).toBe(false);
  });

  it("umbral configurable por el jefe", () => {
    expect(pasaDelUmbral(base, 24, mas(25 * H))).toBe(true);
    expect(pasaDelUmbral(base, 168, mas(100 * H))).toBe(false);
  });

  it("sin nacimiento, umbral inválido o reloj desfasado", () => {
    expect(pasaDelUmbral(null, 72, mas(100 * H))).toBe(false);
    expect(pasaDelUmbral(undefined)).toBe(false);
    expect(pasaDelUmbral(base, 0, mas(73 * H))).toBe(true);
    expect(pasaDelUmbral(base, Number.NaN, mas(71 * H))).toBe(false);
    expect(pasaDelUmbral(base, 72, mas(-5 * H))).toBe(false);
    expect(pasaDelUmbral(new Date(base), 72, new Date(mas(80 * H)))).toBe(true);
  });

  it("no depende de la zona ni de la hora del día (cruza medianoche y fin de mes)", () => {
    const fin = "2026-11-30T23:50:00-06:00";
    const despues = new Date(Date.parse(fin) + 72 * H + MIN).toISOString();
    expect(pasaDelUmbral(fin, 72, despues)).toBe(true);
    expect(horasSinResolver(fin, despues)).toBeCloseTo(72 + 1 / 60, 5);
    expect(horasSinResolver(fin, "2026-11-01T00:00:00Z")).toBe(0);
  });

  it("el umbral dicho corto", () => {
    expect(textoUmbral(72)).toBe("72 h");
    expect(textoUmbral(48)).toBe("48 h");
    expect(textoUmbral(96)).toBe("4 días");
    expect(textoUmbral(168)).toBe("7 días");
    expect(textoUmbral(100)).toBe("100 h");
  });
});

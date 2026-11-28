import { describe, expect, it } from "vitest";
import { edadEnAnios } from "./edad";

describe("edad en años cumplidos", () => {
  it("cumple el día exacto, no antes", () => {
    expect(edadEnAnios("1990-06-15", "2026-06-14")).toBe(35);
    expect(edadEnAnios("1990-06-15", "2026-06-15")).toBe(36);
    expect(edadEnAnios("1990-06-15", "2026-12-31")).toBe(36);
  });

  it("recién nacido tiene 0", () => {
    expect(edadEnAnios("2026-03-01", "2026-03-01")).toBe(0);
    expect(edadEnAnios("2025-03-02", "2026-03-01")).toBe(0);
  });

  it("29 de febrero cumple el 1 de marzo en años no bisiestos", () => {
    expect(edadEnAnios("2004-02-29", "2026-02-28")).toBe(21);
    expect(edadEnAnios("2004-02-29", "2026-03-01")).toBe(22);
    expect(edadEnAnios("2004-02-29", "2028-02-29")).toBe(24);
  });

  it("usa la fecha de Mérida, no la UTC", () => {
    // 2026-06-15 03:00 UTC = 14-jun 21:00 en Mérida: aún no cumple
    expect(edadEnAnios("1990-06-15", new Date("2026-06-15T03:00:00Z"))).toBe(35);
    expect(edadEnAnios("1990-06-15", new Date("2026-06-15T06:00:00Z"))).toBe(36);
  });

  it("rechaza fechas mal formadas o futuras", () => {
    expect(() => edadEnAnios("15/06/1990", "2026-01-01")).toThrow();
    expect(() => edadEnAnios("2027-01-01", "2026-01-01")).toThrow();
    expect(() => edadEnAnios("1990-02-30", "2026-01-01")).toThrow();
    expect(() => edadEnAnios("1990-01-01", "2026-13-01")).toThrow();
  });
});

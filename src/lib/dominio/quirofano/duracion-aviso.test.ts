import { describe, expect, it } from "vitest";
import { duracionDeAviso } from "./duracion-aviso";

describe("cuánto se queda un aviso", () => {
  it("el corto, lo de siempre", () => {
    expect(duracionDeAviso(3200, "Programada")).toBe(3200);
    expect(duracionDeAviso(5000, undefined)).toBe(5000);
  });
  it("el del médico ausente, lo que toma leerlo", () => {
    const texto =
      "Base Ficticio está de vacaciones ese día y no tiene suplente. Considera conseguir uno para esa fecha.";
    expect(duracionDeAviso(3200, "Programada", texto)).toBeGreaterThan(7000);
  });
  it("nunca más de 12 segundos", () => {
    expect(duracionDeAviso(3200, "x".repeat(900))).toBe(12000);
  });
});

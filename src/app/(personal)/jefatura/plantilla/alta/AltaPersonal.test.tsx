import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../acciones", () => ({}));

const { pasosResidente } = await import("./AltaPersonal");

describe("«¿Hasta cuándo rota?»: el primer día que se puede elegir es hoy en el hospital", () => {
  afterEach(() => vi.useRealTimers());

  const minimo = (zona: string) => {
    const paso = pasosResidente([], zona).find((p) => p.id === "fin_rotacion");
    return paso?.tipo === "fecha" && typeof paso.minimo === "function" ? paso.minimo({}) : null;
  };

  it("después de las 18:00 sigue siendo hoy", () => {
    vi.useFakeTimers();
    vi.setSystemTime("2026-12-11T00:30:00Z"); // 18:30 del 10 en Mérida, 16:30 en Tijuana
    expect(minimo("America/Mexico_City")).toBe("2026-12-10");
    expect(minimo("America/Tijuana")).toBe("2026-12-10");
    vi.setSystemTime("2026-12-11T07:00:00Z"); // 01:00 del 11 en el centro, 23:00 del 10 en Tijuana
    expect(minimo("America/Mexico_City")).toBe("2026-12-11");
    expect(minimo("America/Tijuana")).toBe("2026-12-10");
  });
});

import { describe, expect, it } from "vitest";
import { modoNavegacion, type CondicionesNavegacion } from "./navegacion-modo";

const base: CondicionesNavegacion = {
  conVistas: true,
  menosMovimiento: false,
  motorWebKit: false,
  capturaLenta: false,
};

describe("modoNavegacion", () => {
  it("Chromium con captura rápida: View Transition", () => {
    expect(modoNavegacion(base)).toBe("vista");
  });
  it("WebKit: nunca captura antes de navegar (fundido)", () => {
    expect(modoNavegacion({ ...base, motorWebKit: true })).toBe("fundido");
  });
  it("captura lenta ya medida en el dispositivo: fundido", () => {
    expect(modoNavegacion({ ...base, capturaLenta: true })).toBe("fundido");
  });
  it("sin la API: fundido", () => {
    expect(modoNavegacion({ ...base, conVistas: false })).toBe("fundido");
  });
  it("movimiento reducido o nivel Mínimo: directa, en cualquier motor", () => {
    expect(modoNavegacion({ ...base, menosMovimiento: true })).toBe("directa");
    expect(modoNavegacion({ ...base, menosMovimiento: true, motorWebKit: true })).toBe("directa");
  });
});

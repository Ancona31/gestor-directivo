import { describe, expect, it } from "vitest";
import { normalizarHojasPedidas } from "./formatos";

const ID = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
describe("las hojas que «No se imprimió» vuelve a pedir", () => {
  it("un pedido de pendientes no es de hojas", () => {
    expect(normalizarHojasPedidas({ pendientes: [] })).toBeNull();
    expect(normalizarHojasPedidas(null)).toBeNull();
  });
  it("limpia repetidas e ids que no lo son, y sin ninguna lo dice", () => {
    expect(normalizarHojasPedidas({ hojas: [ID, ID, "x", 3] })).toEqual([ID]);
    expect(() => normalizarHojasPedidas({ hojas: ["x"] })).toThrow("No hay solicitudes");
  });
});

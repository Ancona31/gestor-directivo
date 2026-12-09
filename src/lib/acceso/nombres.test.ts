import { describe, expect, it } from "vitest";
import { nombreCorto } from "./nombres";

describe("nombre corto para saludar", () => {
  it("con título: el título y el primer apellido", () => {
    expect(nombreCorto("Dra. Nora Ficción Rey")).toBe("Dra. Ficción");
    expect(nombreCorto("Dr. Kevin")).toBe("Dr. Kevin");
  });
  it("sin título: el nombre de pila", () => {
    expect(nombreCorto("  Ana   Uno ")).toBe("Ana");
    expect(nombreCorto("")).toBe("");
  });
});

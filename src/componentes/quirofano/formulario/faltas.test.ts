import { describe, expect, it } from "vitest";
import { textoFaltas } from "./faltas";

describe("lo que dice el botón del formulario", () => {
  it("nombra hasta dos; con más, cuántas y cuál sigue", () => {
    expect(textoFaltas([])).toBe("");
    expect(textoFaltas(["cirugía"])).toBe("Falta: cirugía");
    expect(textoFaltas(["cirugía", "motivo"])).toBe("Falta: cirugía y motivo");
    expect(textoFaltas(["cirugía", "motivo", "cirujano"])).toBe("Faltan 3 · sigue: cirugía");
  });
  it("dice en qué paso se quedó", () => {
    expect(textoFaltas(["lado"], "Cirugía")).toBe("Falta en Cirugía: lado");
    expect(textoFaltas(["lado", "ruta", "prioridad"], "Cirugía")).toBe(
      "Faltan 3 en Cirugía · sigue: lado",
    );
  });
  it("usa «e» antes de i", () => {
    expect(textoFaltas(["prioridad", "incapacidad"])).toBe("Falta: prioridad e incapacidad");
  });
});

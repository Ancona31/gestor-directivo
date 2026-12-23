import { describe, expect, it } from "vitest";
import { textoFaltas } from "./faltas";

describe("lo que dice el botón del formulario", () => {
  it("nombra todo lo que falta, sin contarlo", () => {
    expect(textoFaltas([])).toBe("");
    expect(textoFaltas(["cirugía"])).toBe("Falta: cirugía");
    expect(textoFaltas(["cirugía", "motivo"])).toBe("Falta: cirugía y motivo");
    expect(textoFaltas(["cirugía", "motivo", "cirujano"])).toBe(
      "Falta: cirugía, motivo y cirujano",
    );
  });
  it("usa «e» antes de i", () => {
    expect(textoFaltas(["prioridad", "incapacidad"])).toBe("Falta: prioridad e incapacidad");
  });
});

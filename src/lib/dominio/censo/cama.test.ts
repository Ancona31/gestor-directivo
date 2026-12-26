import { describe, expect, it } from "vitest";
import {
  camasCompartidas,
  contadorCama,
  escalonCama,
  LARGO_MAXIMO_CAMA,
  recortarCama,
} from "./cama";

describe("cama de hasta 8 caracteres (0500)", () => {
  it("recorta lo escrito y cuenta lo que lleva", () => {
    expect(LARGO_MAXIMO_CAMA).toBe(8);
    expect(recortarCama("Aislado de tercer piso")).toBe("Aislado ");
    expect(recortarCama("305-B")).toBe("305-B");
    expect(contadorCama("AISLADO3")).toBe("8 de 8");
    expect(contadorCama(" 305 ")).toBe("3 de 8");
  });

  it("el escalón de letra de la insignia sigue al ancho, no solo al largo", () => {
    expect(escalonCama("305")).toBe("normal");
    expect(escalonCama("305-B")).toBe("normal");
    expect(escalonCama("URG")).toBe("normal");
    expect(escalonCama("MI-214")).toBe("media");
    expect(escalonCama("WWWW")).toBe("media");
    expect(escalonCama("AISLADO3")).toBe("chica");
    expect(escalonCama("WWWWWWWW")).toBe("chica");
    expect(escalonCama(null)).toBe("normal");
  });
});

describe("dos pacientes con la misma cama anotada (1359)", () => {
  const p = (estancia_id: string, cama: string | null, cama_ajena = false) => ({
    estancia_id,
    cama,
    cama_ajena,
    paciente: { nombre: estancia_id.toUpperCase() },
  });

  it("dice a cada uno con quién la comparte", () => {
    const r = camasCompartidas([p("a", "S6"), p("b", "s6 ", true), p("c", "S7")], ["b"]);
    expect([...r]).toEqual([
      ["a", "B"],
      ["b", "A"],
    ]);
  });

  it("una cama prestada que solo se llama igual no cuenta, ni quien no tiene cama", () => {
    expect(camasCompartidas([p("a", "S6"), p("b", "S6", true)], []).size).toBe(0);
    expect(camasCompartidas([p("a", "S6"), p("b", "S6", true)], ["x"]).size).toBe(0);
    expect(camasCompartidas([p("a", null), p("b", null, true)], ["b"]).size).toBe(0);
  });

  it("deja de contar en cuanto uno cambia de cama", () => {
    expect(camasCompartidas([p("a", "S8"), p("b", "S6", true)], ["b"]).size).toBe(0);
  });
});

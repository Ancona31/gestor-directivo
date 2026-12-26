import { describe, expect, it } from "vitest";
import {
  camasCompartidas,
  claveDeCama,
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
  const p = (estancia_id: string) => ({
    estancia_id,
    paciente: { nombre: estancia_id.toUpperCase() },
  });
  const censo = [p("a"), p("b"), p("c")];

  it("dice a cada uno con quién la comparte", () => {
    expect([...camasCompartidas(censo, { b: ["a"] })]).toEqual([
      ["a", "B"],
      ["b", "A"],
    ]);
    expect([...camasCompartidas(censo, { b: ["a", "c"], c: ["a", "b"] })]).toEqual([
      ["a", "B y C"],
      ["b", "A y C"],
      ["c", "A y B"],
    ]);
  });

  it("solo cuenta lo que dice la base: ni una prestada que se llama igual, ni quien ya no está", () => {
    expect(camasCompartidas(censo, {}).size).toBe(0);
    expect(camasCompartidas(censo, { b: [] }).size).toBe(0);
    expect(camasCompartidas(censo, { x: ["y"] }).size).toBe(0);
  });
});

describe("la misma cama escrita distinto (1359)", () => {
  it("los espacios y las mayúsculas no cuentan", () => {
    for (const c of ["S6", "s6", "S 6", "S6\t", "S6\n", "S\u00a06"])
      expect(claveDeCama(c, ["S6", "S7"])).toBe("S6");
  });

  it("si el catálogo tiene las dos, se respetan", () => {
    const catalogo = ["1 A", "1A"];
    expect(claveDeCama("1a", catalogo)).toBe("1A");
    expect(claveDeCama("1  a", catalogo)).toBe("1 A");
    expect(claveDeCama("1 A", ["1 A"])).toBe(claveDeCama("1A", ["1 A"]));
  });
});

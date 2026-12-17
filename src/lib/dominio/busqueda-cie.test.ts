import { describe, expect, it } from "vitest";
import { consultaBuscable, ESPERA_BUSQUEDA_MS, pareceCodigo } from "./busqueda-cie";

describe("cuándo busca un buscador CIE", () => {
  it("texto desde tres letras; lo que parece código desde dos", () => {
    expect(consultaBuscable("ca")).toBeNull();
    expect(consultaBuscable(" cad ")).toBe("cad");
    expect(consultaBuscable("s7")).toBe("s7");
    expect(consultaBuscable("79")).toBe("79");
    expect(consultaBuscable("s")).toBeNull();
  });

  it("parece código: letra y dígito, o dígito", () => {
    expect(pareceCodigo("S72.0")).toBe(true);
    expect(pareceCodigo("79.35")).toBe(true);
    expect(pareceCodigo("fx")).toBe(false);
    expect(pareceCodigo("sacro")).toBe(false);
  });

  it("espera poco tras la última tecla", () => {
    expect(ESPERA_BUSQUEDA_MS).toBeLessThanOrEqual(150);
  });
});

import { describe, expect, it } from "vitest";
import { contadorCama, escalonCama, LARGO_MAXIMO_CAMA, recortarCama } from "./cama";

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

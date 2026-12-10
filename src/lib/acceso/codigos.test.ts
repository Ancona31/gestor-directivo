import { describe, expect, it } from "vitest";
import {
  codigoConForma,
  escribiendoCodigo,
  formatearCodigo,
  fragmentoDelQr,
  generarCodigo,
  leerFragmentoDelQr,
  mensajeIncorrecto,
  normalizarCodigo,
} from "./codigos";

describe("códigos de un solo uso (8 números, 0816)", () => {
  it("normaliza lo escrito: solo números", () => {
    expect(normalizarCodigo(" 4829-1735 ")).toBe("48291735");
    expect(normalizarCodigo("4829 1735")).toBe("48291735");
    expect(codigoConForma("48291735")).toBe(true);
    expect(codigoConForma("4829173")).toBe(false);
    expect(codigoConForma("482917355")).toBe(false);
    expect(codigoConForma("4829173A")).toBe(false);
  });

  it("se escribe «0000 0000» y así se va formando en el campo", () => {
    expect(formatearCodigo("48291735")).toBe("4829 1735");
    expect(escribiendoCodigo("4829")).toBe("4829");
    expect(escribiendoCodigo("48291")).toBe("4829 1");
    expect(escribiendoCodigo("4829 1735 99")).toBe("4829 1735");
    expect(escribiendoCodigo("ab48c")).toBe("48");
  });

  it("genera 8 números sin sesgo (descarta 250–255)", () => {
    for (let i = 0; i < 200; i++) expect(codigoConForma(generarCodigo())).toBe(true);
    let vuelta = 0;
    const fijo = (b: Uint8Array) => b.fill(vuelta++ === 0 ? 255 : 13);
    expect(generarCodigo(fijo)).toBe("3".repeat(8));
  });

  it("el QR lleva a la persona y su código en el fragmento, y se lee de vuelta", () => {
    const persona = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
    const fragmento = fragmentoDelQr(persona, "4829 1735");
    expect(fragmento).toBe("#p=0a1b2c3d4e5f4a6b8c7d9e0f1a2b3c4d&c=48291735");
    expect(leerFragmentoDelQr(fragmento)).toEqual({ personaId: persona, codigo: "48291735" });
    expect(leerFragmentoDelQr("")).toBeNull();
    expect(leerFragmentoDelQr("#p=xyz&c=48291735")).toBeNull();
    expect(leerFragmentoDelQr("#p=0a1b2c3d4e5f4a6b8c7d9e0f1a2b3c4d&c=4829")).toBeNull();
  });

  it("dice cuántos intentos le quedan", () => {
    expect(mensajeIncorrecto(3)).toBe("Ese código no es correcto. Te quedan 3 intentos.");
    expect(mensajeIncorrecto(1)).toBe("Ese código no es correcto. Te queda 1 intento.");
    expect(mensajeIncorrecto(null)).toBe("Ese código no es correcto.");
  });
});

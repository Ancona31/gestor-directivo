import { describe, expect, it } from "vitest";
import {
  codigoConForma,
  codigoTrivial,
  escribiendoCodigo,
  formatearCodigo,
  fragmentoDelQr,
  generarCodigo,
  LARGO_CODIGO,
  leerFragmentoDelQr,
  mensajeIncorrecto,
  normalizarCodigo,
} from "./codigos";

describe("códigos de un solo uso (4 números, decisión del jefe del 10 dic 2026)", () => {
  it("el largo es 4", () => {
    expect(LARGO_CODIGO).toBe(4);
  });

  it("normaliza lo escrito: solo números", () => {
    expect(normalizarCodigo(" 48-29 ")).toBe("4829");
    expect(normalizarCodigo("48 29")).toBe("4829");
    expect(codigoConForma("4829")).toBe(true);
    expect(codigoConForma("482")).toBe(false);
    expect(codigoConForma("48291")).toBe(false);
    expect(codigoConForma("48291735")).toBe(false);
    expect(codigoConForma("482A")).toBe(false);
  });

  it("se escribe «0000», sin espacios, y así se va formando en el campo", () => {
    expect(formatearCodigo("4829")).toBe("4829");
    expect(formatearCodigo(" 48 29")).toBe("4829");
    expect(escribiendoCodigo("48")).toBe("48");
    expect(escribiendoCodigo("4829")).toBe("4829");
    expect(escribiendoCodigo("4829 1")).toBe("4829");
    expect(escribiendoCodigo("ab48c")).toBe("48");
  });

  it("genera 4 números sin sesgo (descarta 250–255)", () => {
    for (let i = 0; i < 500; i++) expect(codigoConForma(generarCodigo())).toBe(true);
    // 255 se descarta; 13, 14, 16, 17 → «3467».
    const azar = (b: Uint8Array) => {
      b.set([255, 13, 14, 16, 17, 0, 0, 0]);
      return b;
    };
    expect(generarCodigo(azar)).toBe("3467");
  });

  it("nunca da un código trivial: si sale uno, genera otro al azar", () => {
    for (const c of ["0000", "1111", "1234", "9876", "1212", "1122", "2580", "1990", "2026"])
      expect(codigoTrivial(c)).toBe(true);
    expect(codigoTrivial("3467")).toBe(false);
    expect(codigoTrivial("4829")).toBe(false);

    // Primero sale «1234» (trivial), luego «0000» (trivial) y al final «4829».
    const tandas = [
      [1, 2, 3, 4, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0],
      [4, 8, 2, 9, 0, 0, 0, 0],
    ];
    let i = 0;
    const azar = (b: Uint8Array) => {
      b.set(tandas[Math.min(i++, tandas.length - 1)]);
      return b;
    };
    expect(generarCodigo(azar)).toBe("4829");
    for (let n = 0; n < 2000; n++) expect(codigoTrivial(generarCodigo())).toBe(false);
  });

  it("el QR lleva a la persona y su código en el fragmento, y se lee de vuelta", () => {
    const persona = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
    const fragmento = fragmentoDelQr(persona, "4829");
    expect(fragmento).toBe("#p=0a1b2c3d4e5f4a6b8c7d9e0f1a2b3c4d&c=4829");
    expect(leerFragmentoDelQr(fragmento)).toEqual({ personaId: persona, codigo: "4829" });
    expect(leerFragmentoDelQr("")).toBeNull();
    expect(leerFragmentoDelQr("#p=xyz&c=4829")).toBeNull();
    expect(leerFragmentoDelQr("#p=0a1b2c3d4e5f4a6b8c7d9e0f1a2b3c4d&c=482")).toBeNull();
    expect(leerFragmentoDelQr("#p=0a1b2c3d4e5f4a6b8c7d9e0f1a2b3c4d&c=48291735")).toBeNull();
  });

  it("dice cuántos intentos le quedan", () => {
    expect(mensajeIncorrecto(3)).toBe("Ese código no es correcto. Te quedan 3 intentos.");
    expect(mensajeIncorrecto(1)).toBe("Ese código no es correcto. Te queda 1 intento.");
    expect(mensajeIncorrecto(null)).toBe("Ese código no es correcto.");
  });
});

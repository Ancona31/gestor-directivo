import { describe, expect, it } from "vitest";
import {
  ALFABETO_CODIGO,
  codigoConForma,
  escribiendoCodigoAlta,
  formatearCodigo,
  generarCodigo,
  normalizarCodigo,
  tipoPorLargo,
} from "./codigos";

describe("códigos de un solo uso", () => {
  it("el alfabeto no tiene caracteres que se confundan", () => {
    expect(ALFABETO_CODIGO).toHaveLength(25);
    for (const c of "0O1IL2Z5S8B") expect(ALFABETO_CODIGO.includes(c)).toBe(false);
  });

  it("normaliza lo escrito y reconoce el tipo por el largo", () => {
    expect(normalizarCodigo(" 7kqm-4dxp ")).toBe("7KQM4DXP");
    expect(tipoPorLargo("7KQM4DXP")).toBe("alta");
    expect(tipoPorLargo("K7QM4D")).toBe("pin");
    expect(tipoPorLargo("K7QM")).toBeNull();
    expect(codigoConForma("K7QM40", "pin")).toBe(false);
  });

  it("se escribe como en la hoja y como lo dicta el jefe", () => {
    expect(formatearCodigo("7KQM4DXP")).toBe("7KQM-4DXP");
    expect(formatearCodigo("K7QM4D")).toBe("K7Q M4D");
    expect(escribiendoCodigoAlta("7kqm4")).toBe("7KQM-4");
    expect(escribiendoCodigoAlta("7kqm")).toBe("7KQM");
  });

  it("genera del alfabeto, con el largo de su tipo y sin sesgo", () => {
    for (let i = 0; i < 200; i++) {
      expect(codigoConForma(generarCodigo("alta"), "alta")).toBe(true);
      expect(codigoConForma(generarCodigo("pin"), "pin")).toBe(true);
    }
    // Los bytes 250–255 se descartan (no caben en múltiplos de 25).
    let vuelta = 0;
    const fijo = (b: Uint8Array) => b.fill(vuelta++ === 0 ? 255 : 26);
    expect(generarCodigo("pin", fijo)).toBe("C".repeat(6));
  });
});

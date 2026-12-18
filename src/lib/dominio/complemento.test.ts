import { describe, expect, it } from "vitest";
import {
  EXPLICACION_COMPLEMENTO,
  NOTA_CODIGO,
  complementoCompleto,
  errorComplemento,
  etiquetaComplemento,
} from "./complemento";

describe("complemento obligatorio (común a Quirófano y Piso)", () => {
  it("vacío o solo espacios: falta, con el mismo mensaje que la base", () => {
    expect(errorComplemento("cie10", "")).toBe(
      "Falta el complemento del diagnóstico: escríbelo como lo dices tú (lado, grado, nivel o clasificación); es lo que verán todos",
    );
    expect(errorComplemento("cie9", "   ")).toMatch(/^Falta el complemento de la operación/);
    expect(errorComplemento("cie9", null)).not.toBeNull();
  });

  it("igual al nombre oficial (sin acentos, mayúsculas ni signos) no es complemento", () => {
    const oficial = "Gonartrosis primaria, bilateral";
    expect(errorComplemento("cie10", "GONARTROSIS PRIMARIA BILATERAL", [oficial])).toMatch(
      /^El complemento del diagnóstico no puede ser solo el nombre del código/,
    );
    expect(errorComplemento("cie10", "Gonartrosis grado 4 derecha", [oficial])).toBeNull();
    expect(
      complementoCompleto("cie9", "Artroplastia total de rodilla", ["Reemplazo total de rodilla"]),
    ).toBe(true);
  });

  it("la etiqueta explica qué es y por qué es obligatorio; el código es para la estadística", () => {
    expect(etiquetaComplemento("cie10")).toBe(
      "Complemento (obligatorio: escríbelo como lo dices tú; es lo que verán todos en el tablero y en la hoja)",
    );
    expect(EXPLICACION_COMPLEMENTO.cie9).toBe(EXPLICACION_COMPLEMENTO.cie10);
    expect(NOTA_CODIGO.cie9).toBe("El código es para la estadística.");
  });
});

import { describe, expect, it } from "vitest";
import { afiliacionDe, afiliacionParaCopiar } from "./afiliacion";

// Datos ficticios.
describe("el número de afiliación del encabezado", () => {
  it("se lee por partes y se copia corrido, sin su agregado", () => {
    expect(
      afiliacionDe({ nss: "9900000001", nss_completo: "99000000010", agregado: "1M1980OR" }),
    ).toEqual({
      grupos: ["9900", "00", "0001", "0"],
      agregado: "1M1980OR",
      copia: "99000000010",
    });
  });

  it("sin dígito verificador ni agregado, lo que hay", () => {
    expect(afiliacionDe({ nss: "9900000001", nss_completo: null, agregado: null })).toEqual({
      grupos: ["9900", "00", "0001"],
      agregado: null,
      copia: "9900000001",
    });
    expect(afiliacionDe({ nss: "99-1" })?.grupos).toEqual(["99-1"]);
  });

  it("sin NSS no hay qué copiar", () => {
    expect(afiliacionDe({ nss: null, nss_completo: null, agregado: "1M1980OR" })).toBeNull();
    expect(afiliacionDe({ nss: " " })).toBeNull();
  });
});

describe("lo que copia el botón: solo el número", () => {
  it.each([
    ["corrido", "99000000010", "99000000010"],
    ["con espacios", " 9900 00 0001 0 ", "99000000010"],
    ["con guiones", "9900-00-0001-0", "99000000010"],
    ["con su agregado", "9900 00 0001 0 1M1980OR", "99000000010"],
    ["con el agregado pegado", "990000000101M1980OR", "99000000010"],
    ["con el agregado en minúsculas", "9900000001 2f1975pe", "9900000001"],
    ["con ceros al inicio", "0012 80 0001 5", "00128000015"],
  ])("%s", (_, numero, copia) => expect(afiliacionParaCopiar(numero)).toBe(copia));

  it("vacío o solo el agregado: nada", () => {
    for (const v of ["", "   ", null, undefined, "1M1980OR"])
      expect(afiliacionParaCopiar(v)).toBe("");
  });
});

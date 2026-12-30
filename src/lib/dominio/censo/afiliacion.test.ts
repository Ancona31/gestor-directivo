import { describe, expect, it } from "vitest";
import { afiliacionDe } from "./afiliacion";

// Datos ficticios.
describe("el número de afiliación del encabezado", () => {
  it("se lee por partes y se copia corrido, con su agregado", () => {
    expect(
      afiliacionDe({ nss: "9900000001", nss_completo: "99000000010", agregado: "1M1980OR" }),
    ).toEqual({
      grupos: ["9900", "00", "0001", "0"],
      agregado: "1M1980OR",
      texto: "99000000010 1M1980OR",
    });
  });

  it("sin dígito verificador ni agregado, lo que hay", () => {
    expect(afiliacionDe({ nss: "9900000001", nss_completo: null, agregado: null })).toEqual({
      grupos: ["9900", "00", "0001"],
      agregado: null,
      texto: "9900000001",
    });
    expect(afiliacionDe({ nss: "99-1" })?.grupos).toEqual(["99-1"]);
  });

  it("sin NSS no hay qué copiar", () => {
    expect(afiliacionDe({ nss: null, nss_completo: null, agregado: "1M1980OR" })).toBeNull();
    expect(afiliacionDe({ nss: " " })).toBeNull();
  });
});

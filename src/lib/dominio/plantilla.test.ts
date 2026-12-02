import { describe, expect, it } from "vitest";
import { textoAusencia } from "./plantilla";

describe("textoAusencia", () => {
  it("con motivo (jefe, su suplente o la propia persona): su nombre", () => {
    expect(textoAusencia("vacaciones")).toBe("Vacaciones");
    expect(textoAusencia("comision")).toBe("Comisión");
    expect(textoAusencia("otro")).toBe("Otra ausencia");
  });

  it("sin motivo (la base no lo manda a los demás, 0270): «Ausente», sin el porqué", () => {
    expect(textoAusencia(null)).toBe("Ausente");
    expect(textoAusencia(undefined)).toBe("Ausente");
    expect(textoAusencia("")).toBe("Ausente");
  });
});

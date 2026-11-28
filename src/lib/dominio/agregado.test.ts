import { describe, expect, it } from "vitest";
import { validarAgregado } from "./agregado";

const motivo = (e: string) => {
  const r = validarAgregado(e, 2026);
  return r.valido ? null : r.motivo;
};

describe("agregado médico", () => {
  it("descompone dígito, sexo, año y régimen", () => {
    expect(validarAgregado("1M1990OR", 2026)).toEqual({
      valido: true,
      agregado: "1M1990OR",
      digito: 1,
      sexo: "M",
      anioNacimiento: 1990,
      regimen: "OR",
    });
    const r = validarAgregado(" 3f-2001 es ", 2026);
    expect(r.valido && [r.agregado, r.sexo, r.regimen]).toEqual(["3F2001ES", "F", "ES"]);
    expect(validarAgregado("6F1950PE", 2026).valido).toBe(true);
  });

  it("rechaza con motivo", () => {
    expect(motivo("")).toBe("vacio");
    expect(motivo("0M1990OR")).toBe("formato"); // dígito 0
    expect(motivo("7M1990OR")).toBe("formato"); // dígito 7
    expect(motivo("1X1990OR")).toBe("formato"); // sexo
    expect(motivo("1M90OR")).toBe("formato"); // año de 2 dígitos
    expect(motivo("1M1990XX")).toBe("formato"); // régimen
    expect(motivo("1M1990ORX")).toBe("formato");
    expect(motivo("1M1899OR")).toBe("anio");
    expect(motivo("1M2027OR")).toBe("anio");
  });
});

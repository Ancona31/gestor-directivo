import { describe, expect, it } from "vitest";
import { digitoVerificadorCurp, validarCurp } from "./curp";

/** Completa 17 caracteres ficticios con su verificador correcto. */
const conVerificador = (diecisiete: string) => diecisiete + digitoVerificadorCurp(diecisiete);

const motivo = (curp: string, verificarDigito = true) => {
  const r = validarCurp(curp, { verificarDigito });
  return r.valida ? null : r.motivo;
};

describe("CURP", () => {
  it("verificador: coincide con el ejemplo de la documentación de RENAPO", () => {
    expect(digitoVerificadorCurp("HEGG560427MVZRRL0")).toBe(4);
  });

  it("extrae fecha (siglo XX con dígito en la posición 17) y sexo femenino", () => {
    expect(validarCurp("HEGG560427MVZRRL04")).toEqual({
      valida: true,
      curp: "HEGG560427MVZRRL04",
      fechaNacimiento: "1956-04-27",
      sexo: "F",
      entidad: "VZ",
    });
  });

  it("siglo XXI con letra en la posición 17 y sexo masculino", () => {
    const curp = conVerificador("PEXA050229HYNRRBA"); // 2005 no es bisiesto
    expect(motivo(curp)).toBe("fecha");
    const r = validarCurp(conVerificador("PEXA040229HYNRRBA"));
    expect(r.valida && r.fechaNacimiento).toBe("2004-02-29");
    expect(r.valida && r.sexo).toBe("M");
  });

  it("el mismo AA con dígito es 1900s", () => {
    const r = validarCurp(conVerificador("PEXA040229HYNRRB0"));
    expect(r.valida && r.fechaNacimiento).toBe("1904-02-29");
  });

  it("normaliza minúsculas y espacios", () => {
    expect(validarCurp(" hegg 560427 mvzrrl04 ").valida).toBe(true);
  });

  it("sexo X (no binario) es válido pero sin sexo M/F", () => {
    const r = validarCurp(conVerificador("PEXA900101XYNRRB0"));
    expect(r.valida && r.sexo).toBeNull();
  });

  it("nacido en el extranjero (NE)", () => {
    expect(validarCurp(conVerificador("PEXA900101HNERRB0")).valida).toBe(true);
  });

  it("rechaza con motivo", () => {
    expect(motivo("")).toBe("vacia");
    expect(motivo("HEGG560427MVZRRL0")).toBe("longitud");
    expect(motivo("HEGG560427MVZRRL045")).toBe("longitud");
    expect(motivo("H1GG560427MVZRRL04")).toBe("formato");
    expect(motivo("HBGG560427MVZRRL04")).toBe("formato"); // 2.ª debe ser vocal o X
    expect(motivo("HEGG560427QVZRRL04")).toBe("formato"); // sexo
    expect(motivo("HEGG560427MVZARL04")).toBe("formato"); // vocal en consonantes
    expect(motivo("HEGG560427MXXRRL04")).toBe("entidad");
    expect(motivo("HEGG561327MVZRRL04", false)).toBe("fecha"); // mes 13
    expect(motivo("HEGG560027MVZRRL04", false)).toBe("fecha"); // mes 00
    expect(motivo("HEGG560431MVZRRL04", false)).toBe("fecha"); // 31 de abril
    expect(motivo("HEGG560427MVZRRL05")).toBe("verificador");
  });

  it("puede omitir el dígito verificador", () => {
    expect(motivo("HEGG560427MVZRRL05", false)).toBeNull();
  });
});

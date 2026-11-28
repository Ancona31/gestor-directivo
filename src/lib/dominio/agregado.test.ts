import { describe, expect, it } from "vitest";
import { edadAproximada, normalizarAgregado, validarAgregado } from "./agregado";

// Los mismos casos están en supabase/tests/016_ajustes_censo.sql (app.agregado_valido).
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
    expect(validarAgregado("6F2005PE", 2026)).toMatchObject({
      digito: 6,
      sexo: "F",
      anioNacimiento: 2005,
      regimen: "PE",
    });
    expect(validarAgregado("2F1985ES", 2026).valido).toBe(true);
    expect(validarAgregado("6F1950PE", 2026).valido).toBe(true);
  });

  it("normaliza minúsculas, espacios y guiones", () => {
    expect(normalizarAgregado(" 1m 1990 or ")).toBe("1M1990OR");
    expect(validarAgregado(" 1m1990or ", 2026).valido).toBe(true);
    const r = validarAgregado(" 3f-2001 es ", 2026);
    expect(r.valido && [r.agregado, r.sexo, r.regimen]).toEqual(["3F2001ES", "F", "ES"]);
  });

  it("rechaza con motivo", () => {
    expect(motivo("")).toBe("vacio");
    expect(motivo("   ")).toBe("vacio");
    for (const malo of [
      "0M1990OR", // dígito 0
      "7M1990OR", // dígito 7
      "1X1990OR", // sexo
      "1M90OR", // año de 2 dígitos
      "1M1990XX", // régimen
      "1M1990O",
      "1M1990ORX",
      "M11990OR", // orden
    ]) {
      expect(motivo(malo), malo).toBe("formato");
    }
    expect(motivo("1M1899OR")).toBe("anio");
    expect(motivo("1M1890OR")).toBe("anio");
    expect(motivo("1M2027OR")).toBe("anio"); // posterior al año en curso
  });

  it("por omisión acota con el año en curso en Mérida", () => {
    expect(validarAgregado("1M1990OR").valido).toBe(true);
    expect(validarAgregado("1M2999OR").valido).toBe(false);
  });

  it("propone la edad por el año (aproximada)", () => {
    expect(edadAproximada(1990, "2026-11-28")).toBe(36);
    expect(edadAproximada(2026, "2026-01-01")).toBe(0);
    // A las 03:00 UTC del 1 de enero aún es 31 de diciembre en Mérida
    expect(edadAproximada(1990, new Date("2027-01-01T03:00:00Z"))).toBe(36);
  });
});

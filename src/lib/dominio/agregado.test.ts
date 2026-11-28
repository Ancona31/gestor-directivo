import { describe, expect, it } from "vitest";
import { edadAproximada, normalizarAgregado, validarAgregado } from "./agregado";

// Los mismos casos están en supabase/tests/016_ajustes_censo.sql (app.agregado_valido).
describe("Agregado médico", () => {
  it("acepta el formato y extrae sexo, año y régimen", () => {
    expect(validarAgregado("1M1990OR")).toEqual({
      valido: true,
      agregado: "1M1990OR",
      sexo: "M",
      anioNacimiento: 1990,
      regimen: "OR",
    });
    expect(validarAgregado("6F2005PE")).toMatchObject({
      sexo: "F",
      anioNacimiento: 2005,
      regimen: "PE",
    });
    expect(validarAgregado("2F1985ES").valido).toBe(true);
  });

  it("normaliza minúsculas y espacios", () => {
    expect(normalizarAgregado(" 1m 1990 or ")).toBe("1M1990OR");
    expect(validarAgregado(" 1m1990or ").valido).toBe(true);
  });

  it("rechaza lo que no sigue el formato", () => {
    const motivo = (e: string) => {
      const r = validarAgregado(e);
      return r.valido ? null : r.motivo;
    };
    expect(motivo("")).toBe("vacio");
    expect(motivo("   ")).toBe("vacio");
    for (const malo of [
      "0M1990OR", // dígito fuera de 1–6
      "7M1990OR",
      "1X1990OR", // sexo
      "1M90OR", // año de 2 dígitos
      "1M1890OR", // año fuera de 19xx/20xx
      "1M1990XX", // régimen
      "1M1990O",
      "1M1990ORX",
      "M11990OR",
    ]) {
      expect(motivo(malo), malo).toBe("formato");
    }
  });

  it("propone la edad por el año (aproximada)", () => {
    expect(edadAproximada(1990, "2026-11-28")).toBe(36);
    expect(edadAproximada(2026, "2026-01-01")).toBe(0);
    // A medianoche UTC del 1 de enero aún es 31 de diciembre en Mérida
    expect(edadAproximada(1990, new Date("2027-01-01T03:00:00Z"))).toBe(36);
  });
});

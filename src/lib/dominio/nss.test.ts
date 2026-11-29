import { describe, expect, it } from "vitest";
import {
  digitoVerificadorNss,
  generarNssDePrueba,
  normalizarNss,
  nssCompleto,
  validarNss,
} from "./nss";

// Los mismos casos están en supabase/tests/016_ajustes_censo.sql (app.nss_canonico).
describe("NSS del IMSS", () => {
  it("calcula el verificador con Luhn sobre los 10 primeros dígitos", () => {
    // 1·1 + 2·2 + 3·1 + 4·2 + 5·1 + 6·2(=12→3) + 7·1 + 8·2(=16→7) + 9·1 + 0·2 = 47 → 3
    expect(digitoVerificadorNss("1234567890")).toBe(3);
    expect(digitoVerificadorNss("0000000000")).toBe(0);
    expect(() => digitoVerificadorNss("123")).toThrow();
    expect(nssCompleto("1234567890")).toBe("12345678903");
  });

  it("normaliza espacios, guiones y puntos", () => {
    expect(normalizarNss(" 12-34 567.890 3 ")).toBe("12345678903");
  });

  it("acepta 11 dígitos con verificador correcto y guarda los 10 canónicos", () => {
    expect(validarNss("1234-5678-903")).toEqual({
      valido: true,
      nss: "1234567890",
      digitoVerificador: 3,
      completo: "12345678903",
      conVerificador: true,
    });
    expect(validarNss("00000000000").valido).toBe(true);
  });

  it("acepta 10 dígitos sin verificador: misma forma canónica que con él", () => {
    const sin = validarNss("1234567890");
    const con = validarNss("12345678903");
    expect(sin).toMatchObject({ valido: true, nss: "1234567890", completo: "12345678903" });
    expect(sin.valido && !sin.conVerificador).toBe(true);
    expect(sin.valido && con.valido && sin.nss === con.nss).toBe(true);
  });

  it("con verificador opcional (de omisión) acepta 10 dígitos y sigue comprobando los 11", () => {
    expect(validarNss("1234567890", { verificadorOpcional: true })).toMatchObject({
      valido: true,
      nss: "1234567890",
      conVerificador: false,
    });
    expect(validarNss("12345678903", { verificadorOpcional: true }).valido).toBe(true);
    const r = validarNss("12345678904", { verificadorOpcional: true });
    expect(r.valido ? null : r.motivo).toBe("verificador");
    const corto = validarNss("123456789", { verificadorOpcional: true });
    expect(corto.valido ? null : corto.motivo).toBe("longitud");
  });

  it("sin verificador opcional exige los 11", () => {
    const sinOpcion = validarNss("1234567890", { verificadorOpcional: false });
    expect(sinOpcion.valido ? null : sinOpcion.motivo).toBe("longitud");
    if (!sinOpcion.valido) expect(sinOpcion.mensaje).toMatch(/11/);
    expect(validarNss("12345678903", { verificadorOpcional: false }).valido).toBe(true);
  });

  it("explica por qué rechaza", () => {
    const motivo = (e: string) => {
      const r = validarNss(e);
      return r.valido ? null : r.motivo;
    };
    expect(motivo("")).toBe("vacio");
    expect(motivo("  - ")).toBe("vacio");
    expect(motivo("1234567890A")).toBe("caracteres");
    expect(motivo("123456789")).toBe("longitud");
    expect(motivo("123456789031")).toBe("longitud");
    expect(motivo("12345678904")).toBe("verificador");
  });

  it("todo error trae un mensaje en español", () => {
    const r = validarNss("12345678904");
    expect(r.valido).toBe(false);
    if (!r.valido) expect(r.mensaje).toMatch(/verificador/);
  });

  it("genera NSS de prueba deterministas, completos (11) y válidos", () => {
    expect(generarNssDePrueba(7)).toBe(generarNssDePrueba(7));
    expect(generarNssDePrueba("paciente-1")).toBe(generarNssDePrueba("paciente-1"));
    expect(generarNssDePrueba(1)).not.toBe(generarNssDePrueba(2));
    for (let i = 0; i < 500; i++) {
      const nss = generarNssDePrueba(i);
      expect(nss).toMatch(/^\d{11}$/);
      const r = validarNss(nss);
      expect(r.valido && r.completo === nss && r.nss === nss.slice(0, 10)).toBe(true);
    }
  });
});

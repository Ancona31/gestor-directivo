import { describe, expect, it } from "vitest";
import {
  digitoVerificadorNss,
  generarNssDePrueba,
  normalizarNss,
  limpiarNssCaptura,
  MENSAJE_VERIFICADOR_NSS,
  nssCompleto,
  nssParaGuardar,
  validarNss,
  validarNssCaptura,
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

// La regla de captura (Piso y Quirófano): 10 obligatorios; el 11.º, opcional y comprobado.
describe("NSS al capturarlo", () => {
  const DIEZ = "9700001234"; // ficticio
  const BUENO = DIEZ + digitoVerificadorNss(DIEZ);
  const MALO = DIEZ + ((digitoVerificadorNss(DIEZ) + 1) % 10);

  it("10 dígitos: válido, se guardan los 10", () => {
    expect(validarNssCaptura(DIEZ)).toEqual({ valido: true, nss: DIEZ, conVerificador: false });
    expect(nssParaGuardar(DIEZ)).toBe(DIEZ);
  });

  it("11 con el verificador correcto: válido, se guardan solo los 10", () => {
    expect(validarNssCaptura(BUENO)).toEqual({ valido: true, nss: DIEZ, conVerificador: true });
    expect(nssParaGuardar(BUENO)).toBe(DIEZ);
  });

  it("11 con el verificador equivocado: el aviso exacto, y nada que guardar", () => {
    expect(validarNssCaptura(MALO)).toEqual({
      valido: false,
      motivo: "verificador",
      mensaje: "El dígito verificador no coincide; revisa el número.",
    });
    expect(MENSAJE_VERIFICADOR_NSS).toBe("El dígito verificador no coincide; revisa el número.");
    expect(nssParaGuardar(MALO)).toBeNull();
  });

  it("menos de 10, más de 11, vacío o con letras: rechazado", () => {
    expect(validarNssCaptura("970000123")).toMatchObject({ valido: false, motivo: "corto" });
    expect(validarNssCaptura(BUENO + "1")).toMatchObject({ valido: false, motivo: "largo" });
    expect(validarNssCaptura("   ")).toMatchObject({ valido: false, motivo: "vacio" });
    expect(validarNssCaptura(null)).toMatchObject({ valido: false, motivo: "vacio" });
    expect(validarNssCaptura("97000O1234")).toMatchObject({ valido: false, motivo: "caracteres" });
  });

  it("espacios, guiones y puntos no cuentan", () => {
    expect(nssParaGuardar(" 97-0000 1234 ")).toBe(DIEZ);
    expect(nssParaGuardar(`${DIEZ.slice(0, 4)}-${DIEZ.slice(4)}.${BUENO[10]}`)).toBe(DIEZ);
    expect(validarNssCaptura(`${DIEZ.slice(0, 5)} ${DIEZ.slice(5)}-${MALO[10]}`)).toMatchObject({
      valido: false,
      motivo: "verificador",
    });
    expect(limpiarNssCaptura("97-0000-1234-5-6")).toBe("97000012345");
  });
});

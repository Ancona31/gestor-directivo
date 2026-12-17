import { describe, expect, it } from "vitest";
import { digitoVerificadorNss } from "../nss";
import {
  limpiarNssCaptura,
  MENSAJE_VERIFICADOR_NSS,
  nssParaGuardar,
  pistaNssQuirofano,
  validarNssQuirofano,
} from "./nss";

const DIEZ = "9800001121"; // ficticio
const BUENO = DIEZ + digitoVerificadorNss(DIEZ);
const MALO = DIEZ + ((digitoVerificadorNss(DIEZ) + 1) % 10);

describe("NSS de Quirófano: 10 obligatorios, el 11.º opcional y comprobado", () => {
  it("10 dígitos: válido, se guardan los 10", () => {
    expect(validarNssQuirofano(DIEZ)).toEqual({ valido: true, nss: DIEZ, conVerificador: false });
    expect(nssParaGuardar(DIEZ)).toBe(DIEZ);
  });

  it("11 con el verificador bueno: válido, se guardan solo los 10", () => {
    expect(validarNssQuirofano(BUENO)).toEqual({ valido: true, nss: DIEZ, conVerificador: true });
    expect(nssParaGuardar(BUENO)).toBe(DIEZ);
  });

  it("11 con el verificador malo: no se deja guardar, con mensaje claro", () => {
    expect(validarNssQuirofano(MALO)).toMatchObject({
      valido: false,
      motivo: "verificador",
      mensaje: MENSAJE_VERIFICADOR_NSS,
    });
    expect(nssParaGuardar(MALO)).toBeNull();
  });

  it("9 o 12 dígitos, vacío o con letras: inválido", () => {
    expect(validarNssQuirofano(DIEZ.slice(0, 9))).toMatchObject({ valido: false, motivo: "corto" });
    expect(validarNssQuirofano(BUENO + "0")).toMatchObject({ valido: false, motivo: "largo" });
    expect(validarNssQuirofano("")).toMatchObject({ valido: false, motivo: "vacio" });
    expect(validarNssQuirofano(null)).toMatchObject({ valido: false, motivo: "vacio" });
    expect(validarNssQuirofano("98000O1121")).toMatchObject({
      valido: false,
      motivo: "caracteres",
    });
    for (const x of [DIEZ.slice(0, 9), BUENO + "0", "", "98000O1121"])
      expect(nssParaGuardar(x)).toBeNull();
  });

  it("espacios, guiones y puntos pegados no cuentan", () => {
    expect(nssParaGuardar("98-000 0112.1")).toBe(DIEZ);
    expect(nssParaGuardar(` ${DIEZ.slice(0, 5)}-${BUENO.slice(5)} `)).toBe(DIEZ);
    expect(nssParaGuardar(`${DIEZ.slice(0, 5)} ${MALO.slice(5)}`)).toBeNull();
  });

  it("captura: solo dígitos, a lo más 11", () => {
    expect(limpiarNssCaptura("98-000 0112 17 9")).toBe("98000011217");
    expect(limpiarNssCaptura("ab98")).toBe("98");
  });

  it("contador: «n de 10 dígitos» → «NSS completo» → «Verificador correcto»", () => {
    expect(pistaNssQuirofano("")).toEqual({ tono: null, texto: null });
    expect(pistaNssQuirofano("98000")).toEqual({ tono: null, texto: "5 de 10 dígitos" });
    expect(pistaNssQuirofano(DIEZ)).toEqual({ tono: "ok", texto: "NSS completo" });
    expect(pistaNssQuirofano(BUENO)).toEqual({ tono: "ok", texto: "Verificador correcto" });
    expect(pistaNssQuirofano(MALO)).toEqual({ tono: "error", texto: MENSAJE_VERIFICADOR_NSS });
  });
});

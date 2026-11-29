import { describe, expect, it } from "vitest";
import {
  claveDeServicio,
  codigoCoincide,
  codigoConfigurado,
  LARGO_MINIMO_CODIGO,
  limpiarPrimerArranque,
  problemaPrimerArranque,
  type DatosPrimerArranque,
} from "./primer-arranque";

const CODIGO = "codigo-de-prueba-largo-0123456789";

describe("codigoConfigurado", () => {
  it("sin variable, vacía o corta, la instalación está apagada", () => {
    expect(codigoConfigurado(undefined)).toBeNull();
    expect(codigoConfigurado("")).toBeNull();
    expect(codigoConfigurado("   ")).toBeNull();
    expect(codigoConfigurado("x".repeat(LARGO_MINIMO_CODIGO - 1))).toBeNull();
  });

  it("con un código largo, encendida (sin espacios alrededor)", () => {
    expect(codigoConfigurado(`  ${CODIGO}\n`)).toBe(CODIGO);
  });
});

describe("codigoCoincide", () => {
  it("solo el código exacto (se perdonan espacios alrededor de lo tecleado)", () => {
    expect(codigoCoincide(CODIGO, CODIGO)).toBe(true);
    expect(codigoCoincide(` ${CODIGO} `, CODIGO)).toBe(true);
    expect(codigoCoincide(CODIGO.slice(0, -1), CODIGO)).toBe(false);
    expect(codigoCoincide(`${CODIGO}x`, CODIGO)).toBe(false);
    expect(codigoCoincide("", CODIGO)).toBe(false);
    expect(codigoCoincide(CODIGO.toUpperCase(), CODIGO)).toBe(false);
  });
});

describe("claveDeServicio", () => {
  it("sin acentos, en minúsculas y con guiones", () => {
    expect(claveDeServicio("Traumatología y Ortopedia")).toBe("traumatologia-y-ortopedia");
    expect(claveDeServicio("  Cirugía General — 2.º piso ")).toBe("cirugia-general-2-piso");
    expect(claveDeServicio("¡¡!!")).toBe("");
    expect(claveDeServicio("a".repeat(60))).toHaveLength(40);
  });
});

describe("problemaPrimerArranque", () => {
  const bien: DatosPrimerArranque = {
    unidad: "Hospital General de Prueba",
    servicio: "Traumatología y Ortopedia",
    jefe: "Dr. Dueño Prueba",
    correo: "duenio@ejemplo.test",
    contrasena: "contraseña-larga-1",
    otraVez: "contraseña-larga-1",
  };

  it("datos completos: sin problema, y se limpian", () => {
    expect(problemaPrimerArranque(bien)).toBeNull();
    expect(
      limpiarPrimerArranque({
        ...bien,
        unidad: "  Hospital   General ",
        correo: " Duenio@Ejemplo.TEST ",
      }),
    ).toMatchObject({
      unidad: "Hospital General",
      correo: "duenio@ejemplo.test",
      clave: "traumatologia-y-ortopedia",
    });
  });

  it("cada dato malo con su mensaje", () => {
    expect(problemaPrimerArranque({ ...bien, unidad: "  " })).toMatch(/hospital/);
    expect(problemaPrimerArranque({ ...bien, servicio: "ab" })).toMatch(/servicio/);
    expect(problemaPrimerArranque({ ...bien, servicio: "¡¡!!" })).toMatch(/letras o números/);
    expect(problemaPrimerArranque({ ...bien, jefe: "Ana" })).toMatch(/nombre completo/);
    expect(problemaPrimerArranque({ ...bien, correo: "sin-arroba" })).toMatch(/correo/);
    expect(problemaPrimerArranque({ ...bien, contrasena: "corta", otraVez: "corta" })).toMatch(
      /12/,
    );
    expect(problemaPrimerArranque({ ...bien, otraVez: "otra-distinta-12" })).toMatch(
      /no coinciden/,
    );
  });
});

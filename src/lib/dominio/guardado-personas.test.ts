import { describe, expect, it } from "vitest";
import {
  aceptaVacio,
  escribirCampo,
  escribirRotacion,
  mismosDias,
  textoRotacion,
} from "./guardado-personas";

describe("rotación en la tarjeta de choque", () => {
  it("dice lo que hay", () => {
    expect(textoRotacion({ rotante: false, fin: null })).toBe("De planta");
    expect(textoRotacion({ rotante: true, fin: null })).toBe("Rotante sin fecha");
    expect(textoRotacion({ rotante: true, fin: "2027-02-05" }, 2027)).toBe(
      "Rotante hasta el 5 feb",
    );
    expect(textoRotacion({ rotante: true, fin: "2027-02-05" }, 2026)).toBe(
      "Rotante hasta el 5 feb 2027",
    );
  });
  it("si la pantalla solo enseñaba la fecha, habla solo de la fecha", () => {
    expect(escribirRotacion({ fin: null })).toBe("Sin fecha de fin");
    expect(escribirRotacion({ fin: "2027-02-05" }, 2027)).toBe("Rotante hasta el 5 feb");
  });
  it("lee lo que contesta la base; lo que no entiende queda vacío", () => {
    expect(escribirRotacion({ rotante: false, fin: null })).toBe("De planta");
    expect(escribirRotacion(null)).toBe("");
    expect(escribirRotacion("x")).toBe("");
  });
});

describe("un dato de la ficha en la tarjeta de choque", () => {
  it("lo escribe como la ficha, también vacío", () => {
    expect(escribirCampo("nombre_completo", "Ana Pérez")).toBe("Ana Pérez");
    expect(escribirCampo("turno", "matutino")).toBe("Matutino");
    expect(escribirCampo("turno", null)).toBe("Sin turno");
    expect(escribirCampo("grado", null)).toBe("Sin grado");
    expect(escribirCampo("matricula", "")).toBe("Sin matrícula");
    expect(escribirCampo("telegram_usuario", null)).toBe("Sin registrar");
  });
});

describe("qué dato puede quedar vacío", () => {
  it("la matrícula, en un residente; en un médico de base, no", () => {
    expect(aceptaVacio("matricula", "residente")).toBe(true);
    expect(aceptaVacio("matricula", "medico_base")).toBe(false);
  });
  it("el nombre, en nadie; turno, grado y Telegram, sí", () => {
    for (const tipo of ["jefe", "medico_base", "residente"] as const) {
      expect(aceptaVacio("nombre_completo", tipo)).toBe(false);
      expect(aceptaVacio("telegram_usuario", tipo)).toBe(true);
    }
    expect(aceptaVacio("turno", "medico_base")).toBe(true);
    expect(aceptaVacio("grado", "residente")).toBe(true);
  });
});

describe("si los días cambiaron", () => {
  it("los mismos, en cualquier orden, son iguales; también ninguno", () => {
    expect(mismosDias([1, 3], [3, 1])).toBe(true);
    expect(mismosDias([], [])).toBe(true);
  });
  it("agregar, quitar o cambiar uno no", () => {
    expect(mismosDias([1], [1, 3])).toBe(false);
    expect(mismosDias([1, 3], [1])).toBe(false);
    expect(mismosDias([1, 3], [1, 4])).toBe(false);
  });
});

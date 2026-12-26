import { describe, expect, it } from "vitest";
import { escribirCampo, escribirRotacion, textoRotacion } from "./guardado-personas";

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

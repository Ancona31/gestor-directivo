import { describe, expect, it } from "vitest";
import {
  complementoDeCodigoValido,
  complementoValido,
  faltaComplemento,
  formatoDiagnostico,
  formatoProcedimiento,
  ladoDeTexto,
  repiteDescripcionOficial,
} from "./diagnostico";

describe("formatoProcedimiento", () => {
  it("código y texto: CÓDIGO - texto, como el diagnóstico", () => {
    expect(formatoProcedimiento({ cie9: " 81.54 ", texto: "ATR  derecha" })).toBe(
      "81.54 - ATR derecha",
    );
  });
  it("sin código, el texto; sin texto, el código; sin nada, lo que se pida", () => {
    expect(formatoProcedimiento({ cie9: null, texto: "Artroscopia de rodilla" })).toBe(
      "Artroscopia de rodilla",
    );
    expect(formatoProcedimiento({ cie9: "81.54", texto: "  " })).toBe("81.54");
    expect(formatoProcedimiento({})).toBe("");
    expect(formatoProcedimiento({}, "Cirugía")).toBe("Cirugía");
  });
});

describe("formatoDiagnostico", () => {
  it("código y complemento: CÓDIGO - Complemento, sin la descripción oficial", () => {
    expect(
      formatoDiagnostico({
        cie10: "S52.0",
        complemento: "Fractura de olécranon derecho",
        descripcion: "Fractura de la epífisis superior del cúbito",
        lado: "derecho",
      }),
    ).toBe("S52.0 - Fractura de olécranon derecho");
  });

  it("acepta el nombre de la fila del censo (texto)", () => {
    expect(formatoDiagnostico({ cie10: "s72.0", texto: "Fractura de cadera" })).toBe(
      "S72.0 - Fractura de cadera",
    );
  });

  it("sin código: solo el complemento", () => {
    expect(formatoDiagnostico({ cie10: null, complemento: "Fractura de olécranon derecho" })).toBe(
      "Fractura de olécranon derecho",
    );
  });

  it("sin complemento (pacientes de antes): código y descripción como respaldo", () => {
    expect(
      formatoDiagnostico({
        cie10: "S72.0",
        complemento: null,
        descripcion: "Fractura del cuello del fémur",
        lado: "izquierdo",
      }),
    ).toBe("S72.0 - Fractura del cuello del fémur izquierdo");
  });

  it("agrega el lado solo si el complemento no lo dice", () => {
    expect(
      formatoDiagnostico({ cie10: "S52.0", complemento: "Fractura de olécranon", lado: "derecho" }),
    ).toBe("S52.0 - Fractura de olécranon derecho");
    expect(
      formatoDiagnostico({
        cie10: "S82.6",
        complemento: "Fractura de maléolo lateral izquierdo",
        lado: "izquierdo",
      }),
    ).toBe("S82.6 - Fractura de maléolo lateral izquierdo");
    expect(
      formatoDiagnostico({ cie10: "M17.0", complemento: "Gonartrosis", lado: "no_aplica" }),
    ).toBe("M17.0 - Gonartrosis");
  });

  it("limpia espacios y no deja el guion colgando", () => {
    expect(
      formatoDiagnostico({ cie10: " S42.0 ", complemento: "  Fractura   de clavícula " }),
    ).toBe("S42.0 - Fractura de clavícula");
    expect(formatoDiagnostico({ cie10: "S42.0", complemento: "  " })).toBe("S42.0");
  });

  it("sin nada: el texto de respaldo", () => {
    expect(formatoDiagnostico({})).toBe("Sin diagnóstico");
    expect(formatoDiagnostico({ complemento: "" }, "diagnóstico sin capturar")).toBe(
      "diagnóstico sin capturar",
    );
  });
});

describe("ladoDeTexto", () => {
  it("entiende derecho, izquierda, bilateral y abreviaturas", () => {
    expect(ladoDeTexto("Fractura de olécranon derecho")).toBe("derecho");
    expect(ladoDeTexto("Fractura de cadera IZQUIERDA")).toBe("izquierdo");
    expect(ladoDeTexto("Gonartrosis bilateral")).toBe("bilateral");
    expect(ladoDeTexto("Fx radio distal der.")).toBe("derecho");
    expect(ladoDeTexto("Fx tibia izq")).toBe("izquierdo");
  });

  it("no adivina: ambos lados, ninguno o palabras parecidas", () => {
    expect(ladoDeTexto("Fractura de tobillo derecho e izquierdo")).toBeNull();
    expect(ladoDeTexto("Lumbalgia mecánica")).toBeNull();
    expect(ladoDeTexto("Derrame articular de rodilla")).toBeNull();
    expect(ladoDeTexto(null)).toBeNull();
  });
});

describe("complemento", () => {
  it("es obligatorio y tiene largo razonable", () => {
    expect(faltaComplemento({ texto: null })).toBe(true);
    expect(faltaComplemento({ complemento: "  " })).toBe(true);
    expect(faltaComplemento({ complemento: "Fractura de olécranon" })).toBe(false);
    expect(complementoValido("Fx")).toBe(false);
    expect(complementoValido("Fractura de olécranon")).toBe(true);
    expect(complementoValido("x".repeat(301))).toBe(false);
  });
});

describe("complementoDeCodigoValido (complemento obligatorio de un código)", () => {
  const oficial = "Fijación externa de tibia";
  it("pide de 3 a 300 letras, como el complemento diagnóstico", () => {
    expect(complementoDeCodigoValido("", oficial)).toBe(false);
    expect(complementoDeCodigoValido("   ", oficial)).toBe(false);
    expect(complementoDeCodigoValido("Fx", oficial)).toBe(false);
    expect(complementoDeCodigoValido("x".repeat(301), oficial)).toBe(false);
    expect(complementoDeCodigoValido("Tutor externo en tibia derecha", oficial)).toBe(true);
  });
  it("no acepta solo el nombre oficial, sin importar mayúsculas, acentos ni espacios", () => {
    expect(repiteDescripcionOficial("  FIJACION   externa de TIBIA ", oficial)).toBe(true);
    expect(complementoDeCodigoValido("fijación externa de tibia", oficial)).toBe(false);
    expect(complementoDeCodigoValido("Fijación externa de tibia derecha", oficial)).toBe(true);
  });
  it("sin nombre oficial solo cuenta el largo", () => {
    expect(repiteDescripcionOficial("", "")).toBe(false);
    expect(complementoDeCodigoValido("Lavado quirúrgico", null)).toBe(true);
  });
});

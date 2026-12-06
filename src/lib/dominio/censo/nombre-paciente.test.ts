import { describe, expect, it } from "vitest";
import { formaDelNombre, nombrePacienteCorto } from "./nombre-paciente";

describe("nombrePacienteCorto", () => {
  it("nombre y primer apellido", () => {
    expect(nombrePacienteCorto("Daniel Uc Chan")).toBe("Daniel Uc");
    expect(nombrePacienteCorto("Luis Felipe Tun Cauich")).toBe("Luis Felipe Tun");
    expect(nombrePacienteCorto("Karla Itzel Kú Mena")).toBe("Karla Itzel Kú");
  });

  it("con dos partes o una no quita nada", () => {
    expect(nombrePacienteCorto("Ana Pech")).toBe("Ana Pech");
    expect(nombrePacienteCorto("Ana")).toBe("Ana");
  });

  it("las partículas van con la palabra que sigue", () => {
    expect(nombrePacienteCorto("Juan Pérez de la Cruz")).toBe("Juan Pérez");
    expect(nombrePacienteCorto("Juan de la Cruz Pérez")).toBe("Juan de la Cruz");
    expect(nombrePacienteCorto("María de los Ángeles Pérez López")).toBe(
      "María de los Ángeles Pérez",
    );
    expect(nombrePacienteCorto("Rosa del Carmen Chi y Puc")).toBe("Rosa del Carmen Chi");
    expect(nombrePacienteCorto("JOSÉ DE LA CRUZ MAY")).toBe("JOSÉ DE LA CRUZ");
  });

  it("«Apellidos, Nombres» se voltea", () => {
    expect(nombrePacienteCorto("Tun Cauich, Luis Felipe")).toBe("Luis Felipe Tun");
    expect(nombrePacienteCorto("de la Cruz Pérez, Juan")).toBe("Juan de la Cruz");
  });

  it("limpia espacios y nunca queda vacío ni en inicial", () => {
    expect(nombrePacienteCorto("  Sofía   Dzul  Canul ")).toBe("Sofía Dzul");
    expect(nombrePacienteCorto("Ana de")).toBe("Ana de");
    expect(nombrePacienteCorto("Tun,")).toBe("Tun");
    expect(nombrePacienteCorto("")).toBe("");
    expect(nombrePacienteCorto(null)).toBe("");
  });
});

describe("formaDelNombre", () => {
  it("el completo si cabe; si no, el corto; si tampoco, el corto en dos renglones", () => {
    expect(formaDelNombre({ completo: 180, corto: 140, disponible: 199 })).toBe("completo");
    expect(formaDelNombre({ completo: 238.6, corto: 181, disponible: 199 })).toBe("corto");
    // El WebKit del CI (DejaVu Sans): el corto mide 212.7 px en 199 px.
    expect(formaDelNombre({ completo: 281.6, corto: 212.7, disponible: 199 })).toBe(
      "dos-renglones",
    );
  });

  it("holgura de 1 px en contra de la forma larga (redondeo subpíxel)", () => {
    expect(formaDelNombre({ completo: 198, corto: 150, disponible: 199 })).toBe("completo");
    expect(formaDelNombre({ completo: 198.4, corto: 150, disponible: 199 })).toBe("corto");
    expect(formaDelNombre({ completo: 240, corto: 198.4, disponible: 199 })).toBe("dos-renglones");
  });

  it("sin forma corta (corto = completo) no hay «corto»: va a dos renglones", () => {
    expect(formaDelNombre({ completo: 250, corto: 250, disponible: 199 })).toBe("dos-renglones");
  });

  it("sin medida válida se queda en el completo, como sale del servidor", () => {
    expect(formaDelNombre({ completo: 250, corto: 150, disponible: 0 })).toBe("completo");
    expect(formaDelNombre({ completo: Number.NaN, corto: 150, disponible: 199 })).toBe("completo");
  });
});

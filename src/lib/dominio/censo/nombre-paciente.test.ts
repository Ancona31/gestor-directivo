import { describe, expect, it } from "vitest";
import { nombrePacienteCorto } from "./nombre-paciente";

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

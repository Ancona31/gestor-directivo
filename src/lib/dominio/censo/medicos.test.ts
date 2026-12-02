import { describe, expect, it } from "vitest";
import { medicoCorto, nombresCortosMedicos, partesNombre } from "./medicos";

describe("partesNombre", () => {
  it("separa tratamiento, paterno y materno", () => {
    expect(partesNombre("Dra. Ana Cámara Ruiz")).toEqual({
      tratamiento: "Dra.",
      paterno: "Cámara",
      materno: "Ruiz",
    });
    expect(partesNombre("Dr. Prueba Uno")).toEqual({
      tratamiento: "Dr.",
      paterno: "Uno",
      materno: null,
    });
    expect(partesNombre("  dr  Luis   Pech  ")).toMatchObject({
      tratamiento: "Dr.",
      paterno: "Pech",
    });
  });

  it("las partículas van con su apellido", () => {
    expect(partesNombre("Dr. Juan de la Cruz Pérez")).toMatchObject({
      paterno: "de la Cruz",
      materno: "Pérez",
    });
    expect(partesNombre("Dra. María Fernanda del Valle")).toMatchObject({
      paterno: "Fernanda",
      materno: "del Valle",
    });
  });

  it("sin nombre no inventa", () => {
    expect(partesNombre(null)).toEqual({ tratamiento: null, paterno: null, materno: null });
    expect(partesNombre("Ana Cámara Ruiz").tratamiento).toBeNull();
  });
});

describe("nombresCortosMedicos", () => {
  it("solo el apellido con tratamiento", () => {
    const m = nombresCortosMedicos(["Dra. Ana Cámara Ruiz", "Dr. Luis Pech Can", null]);
    expect(m.get("Dra. Ana Cámara Ruiz")).toBe("Dra. Cámara");
    expect(m.get("Dr. Luis Pech Can")).toBe("Dr. Pech");
  });

  it("si se repite el paterno, los dos llevan el segundo apellido", () => {
    const m = nombresCortosMedicos([
      "Dra. Ana Cámara Ruiz",
      "Dr. José Camara Pérez",
      "Dr. Luis Pech Can",
      "Dra. Ana Cámara Ruiz",
    ]);
    expect(m.get("Dra. Ana Cámara Ruiz")).toBe("Dra. Cámara Ruiz");
    expect(m.get("Dr. José Camara Pérez")).toBe("Dr. Camara Pérez");
    expect(m.get("Dr. Luis Pech Can")).toBe("Dr. Pech");
  });

  it("medicoCorto cae al nombre completo si no lo conoce", () => {
    const m = nombresCortosMedicos(["Dra. Ana Cámara Ruiz"]);
    expect(medicoCorto(m, "Dr. Otro Más Nombre")).toBe("Dr. Otro Más Nombre");
    expect(medicoCorto(m, null)).toBeNull();
  });
});

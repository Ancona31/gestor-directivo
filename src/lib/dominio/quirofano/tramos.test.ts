import { describe, expect, it } from "vitest";
import { etiquetaHueco, type CasillaSemana, type ServicioNombrado } from "./tramos";

const SERVICIOS = new Map<string, ServicioNombrado>(
  [
    ["ort", "Traumatología y Ortopedia", "ORT"],
    ["gin", "Ginecología y obstetricia", "GIN"],
    ["oft", "Oftalmología", "OFT"],
    ["orl", "Otorrinolaringología", "ORL"],
    ["cg", "Cirugía general", "CG"],
  ].map(([id, nombre, abreviatura]) => [id, { id, nombre, abreviatura }]),
);

describe("lo que se ve", () => {
  it("el hueco libre para quien mira", () => {
    const deOrt = { asignacion: "servicio" as const, servicioHospitalId: "ort", ofrecido: true };
    expect(etiquetaHueco(deOrt, "ort", SERVICIOS)).toBe("Libre");
    expect(etiquetaHueco(deOrt, "gin", SERVICIOS)).toBe("Disponible");
    expect(etiquetaHueco({ ...deOrt, ofrecido: false }, "gin", SERVICIOS)).toBe("Solo ORT");
    expect(
      etiquetaHueco(
        { asignacion: "colegiada", servicioHospitalId: null, ofrecido: false },
        null,
        SERVICIOS,
      ),
    ).toBe("Libre");
    expect(
      etiquetaHueco(
        { asignacion: "sin_turno", servicioHospitalId: null, ofrecido: false },
        null,
        SERVICIOS,
      ),
    ).toBeNull();
  });
});

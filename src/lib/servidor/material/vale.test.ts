import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { firmaDe } from "./vale";

const medico = {
  persona: "p1",
  nombre: "Dra. Prueba",
  tipo: "medico_base",
  grado: null,
  matricula: "99000001",
  suplente: false,
};

describe("a nombre de quién sale el vale", () => {
  it("el médico, con su matrícula; sin ella, la raya para escribirla", () => {
    expect(firmaDe(medico)).toBe("Dra. Prueba\nMédico de base · Mat. 99000001");
    expect(firmaDe({ ...medico, matricula: null })).toBe(
      "Dra. Prueba\nMédico de base · Mat. ________",
    );
  });
  it("solo quien suple la jefatura dice que la suple; sin nadie, en blanco", () => {
    expect(firmaDe({ ...medico, tipo: "jefe" })).toContain("Jefe de servicio");
    expect(firmaDe({ ...medico, suplente: true })).toContain("Encargado de la jefatura");
    expect(firmaDe(null)).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import {
  resumenFestivos,
  resumenJunta,
  resumenSalas,
  resumenServicios,
  resumenVigencias,
} from "./resumen-configuracion";

describe("Configuración › Quirófano en un renglón por grupo", () => {
  it("salas, servicios, vigencias y junta", () => {
    const propia = { admite: "lista" as const, permitidos: ["a"] };
    const todos = { admite: "todos" as const, permitidos: [] };
    expect(resumenSalas([propia, propia, todos])).toBe("2 propias · 1 de la colegiada");
    expect(resumenSalas([propia])).toBe("1 propia");
    expect(resumenSalas([])).toBe("Aún no hay salas");
    expect(
      resumenServicios([
        { opera: true, quitado: false },
        { opera: true, quitado: true },
        { opera: false, quitado: false },
      ]),
    ).toBe("1 opera · 1 de apoyo");
    expect(resumenVigencias({ laboratorios: 3, vpo: 6, vpa: 3 })).toBe(
      "Lab. 3 · VPO 6 · VPA 3 meses",
    );
    expect(resumenJunta([{ dia: 4, hora: "12:00" }], false)).toBe("Junta los jueves, 12:00");
    expect(resumenJunta([{ dia: 4, hora: "12:00" }], true)).toBe("En pausa");
  });
  it("el festivo que sigue, sin los quitados y cruzando el año", () => {
    expect(resumenFestivos("2026-12-23", [])).toMatch(/^Próximo: viernes 25 de diciembre, /);
    const quitado = {
      id: "1",
      fecha: "2026-12-25",
      nombre: "Navidad",
      cambio: "quitado" as const,
      version: 1,
      deFabrica: true,
      anulado: false,
    };
    expect(resumenFestivos("2026-12-23", [quitado])).toMatch(/^Próximo: viernes 1 de enero, /);
  });
});

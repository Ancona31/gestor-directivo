import { describe, expect, it } from "vitest";
import {
  abrevTurno,
  aMinutos,
  HORARIO_DE_FABRICA,
  jornadaDe,
  minDe,
  validarHorario,
} from "./horario";

describe("horario de la mesa", () => {
  it("fábrica normalizada", () => {
    expect(aMinutos(HORARIO_DE_FABRICA.matutino)).toEqual({
      papel0: 450,
      papel1: 840,
      P: 480,
      F: 810,
      S: 600,
      L: 330,
    });
    expect(aMinutos(HORARIO_DE_FABRICA.vespertino)).toMatchObject({
      P: 900,
      F: 1230,
      S: 1020,
      L: 330,
    });
    expect(aMinutos(HORARIO_DE_FABRICA.nocturno)).toEqual({
      papel0: 1230,
      papel1: 1860,
      P: 1260,
      F: 1860,
      S: 1380,
      L: 600,
    });
  });

  it("jornada: sábado y domingo acumulada; lo demás entre semana", () => {
    expect(jornadaDe("2026-12-19")).toBe("acumulada");
    expect(jornadaDe("2026-12-20")).toBe("acumulada");
    expect(jornadaDe("2026-12-21")).toBe("entre_semana");
    expect(jornadaDe("2026-12-25")).toBe("entre_semana");
  });

  it("validación (los mismos textos que la base)", () => {
    expect(validarHorario(HORARIO_DE_FABRICA.matutino)).toBeNull();
    expect(validarHorario(HORARIO_DE_FABRICA.nocturno)).toBeNull();
    expect(validarHorario({ ...HORARIO_DE_FABRICA.matutino, papelFin: "07:30" })).toMatch(
      /^El horario en papel/,
    );
    expect(validarHorario({ ...HORARIO_DE_FABRICA.matutino, primera: "15:00" })).toMatch(
      /^La primera cirugía/,
    );
    expect(validarHorario({ ...HORARIO_DE_FABRICA.matutino, segundo: "07:50" })).toMatch(
      /^El «2.º no antes de»/,
    );
    expect(
      validarHorario({ ...HORARIO_DE_FABRICA.matutino, fin: "08:20", segundo: "08:10" }),
    ).toMatch(/^El turno debe aprovecharse/);
    expect(validarHorario({ ...HORARIO_DE_FABRICA.matutino, primera: "8:00" })).toBe(
      "Faltan horas del turno",
    );
    expect(minDe("24:00")).toBeNull();
  });

  it("abreviaturas", () => {
    expect(abrevTurno("vespertino", "entre_semana")).toBe("TV");
    expect(abrevTurno("nocturno", "acumulada")).toBe("Noche");
  });
});

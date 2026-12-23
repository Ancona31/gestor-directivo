import { describe, expect, it } from "vitest";

import { cruzaMedianoche, textoTurno, TURNOS_DE_FABRICA, turnosDeLaBase } from "./turnos";

describe("lectura y guardado", () => {
  it("los de la base en orden; lo que falte, de fábrica", () => {
    expect(
      turnosDeLaBase([
        { turno: "nocturno", inicio: "20:00", fin: "08:00" },
        { turno: "matutino", inicio: "07:30", fin: "14:00" },
      ]),
    ).toEqual([
      { turno: "matutino", inicio: "07:30", fin: "14:00" },
      { turno: "vespertino", inicio: "14:00", fin: "20:30" },
      { turno: "nocturno", inicio: "20:00", fin: "08:00" },
    ]);
    expect(turnosDeLaBase(null)).toEqual(TURNOS_DE_FABRICA);
  });
});

describe("textos y ubicación", () => {
  it("nombra el turno y su horario", () => {
    expect(textoTurno(TURNOS_DE_FABRICA[0])).toBe("Matutino · 08:00–14:00");
    expect(textoTurno(TURNOS_DE_FABRICA[2])).toBe("Nocturno · 20:30 a 07:00 del día siguiente");
    expect(cruzaMedianoche(TURNOS_DE_FABRICA[2])).toBe(true);
    expect(cruzaMedianoche(TURNOS_DE_FABRICA[1])).toBe(false);
  });
});

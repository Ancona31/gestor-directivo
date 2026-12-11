import { describe, expect, it } from "vitest";
import type { HorarioTurno } from "./tiempo";
import {
  AVISO_PREPARACION_CERO,
  cruzaMedianoche,
  esJornadaAcumulada,
  MENSAJES_TURNOS,
  textoTurno,
  TURNOS_DE_FABRICA,
  turnosDeLaBase,
  turnosParaGuardar,
  ubicarHora,
  validarPreparacion,
  validarTurnos,
} from "./turnos";

const con = (cambios: Partial<Record<HorarioTurno["turno"], Partial<HorarioTurno>>>) =>
  TURNOS_DE_FABRICA.map((t) => ({ ...t, ...cambios[t.turno] }));

describe("turnos de fábrica", () => {
  it("son los del 11-dic: el nocturno termina a las 07:00 del día siguiente", () => {
    expect(TURNOS_DE_FABRICA).toEqual([
      { turno: "matutino", inicio: "08:00", fin: "14:00" },
      { turno: "vespertino", inicio: "14:00", fin: "20:30" },
      { turno: "nocturno", inicio: "20:30", fin: "07:00" },
    ]);
    expect(validarTurnos(TURNOS_DE_FABRICA)).toBeNull();
  });
});

describe("validarTurnos (espejo de app.fn_guardar_turnos)", () => {
  it("acepta horarios editados sin encimarse", () => {
    expect(
      validarTurnos(
        con({ vespertino: { fin: "20:00" }, nocturno: { inicio: "20:00", fin: "08:00" } }),
      ),
    ).toBeNull();
    expect(validarTurnos(con({ nocturno: { fin: "23:59" } }))).toBeNull();
  });

  it("rechaza encimados, fuera de orden o el nocturno que pasa del matutino", () => {
    expect(validarTurnos(con({ vespertino: { inicio: "13:00" } }))).toBe(MENSAJES_TURNOS.encimados);
    expect(validarTurnos(con({ nocturno: { fin: "09:00" } }))).toBe(MENSAJES_TURNOS.encimados);
    expect(validarTurnos(con({ matutino: { inicio: "15:00", fin: "16:00" } }))).toBe(
      MENSAJES_TURNOS.encimados,
    );
    expect(validarTurnos(con({ vespertino: { fin: "01:00" } }))).toBe(MENSAJES_TURNOS.encimados);
  });

  it("rechaza horas mal escritas, turnos sin duración y la jornada acumulada como turno", () => {
    expect(validarTurnos(con({ matutino: { inicio: "8:00" } }))).toBe(MENSAJES_TURNOS.hora("8:00"));
    expect(validarTurnos(con({ matutino: { fin: "08:00" } }))).toBe(MENSAJES_TURNOS.sinDuracion);
    expect(validarTurnos(TURNOS_DE_FABRICA.slice(0, 2))).toBe(MENSAJES_TURNOS.faltan);
  });
});

describe("preparación de sala", () => {
  it("de 0 a 240; 0 con aviso", () => {
    expect(validarPreparacion(45)).toEqual({ ok: true, aviso: null });
    expect(validarPreparacion(0)).toEqual({ ok: true, aviso: AVISO_PREPARACION_CERO });
    expect(validarPreparacion(241).ok).toBe(false);
    expect(validarPreparacion(-1).ok).toBe(false);
    expect(validarPreparacion(12.5).ok).toBe(false);
  });
});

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

  it("manda solo lo que cambió", () => {
    expect(turnosParaGuardar(con({ vespertino: { fin: "20:00" } }), TURNOS_DE_FABRICA)).toEqual({
      vespertino: { inicio: "14:00", fin: "20:00" },
    });
    expect(Object.keys(turnosParaGuardar(TURNOS_DE_FABRICA))).toHaveLength(3);
  });
});

describe("textos y ubicación", () => {
  it("nombra el turno y su horario", () => {
    expect(textoTurno(TURNOS_DE_FABRICA[0])).toBe("Matutino · 08:00–14:00");
    expect(textoTurno(TURNOS_DE_FABRICA[2])).toBe("Nocturno · 20:30 a 07:00 del día siguiente");
    expect(cruzaMedianoche(TURNOS_DE_FABRICA[2])).toBe(true);
    expect(cruzaMedianoche(TURNOS_DE_FABRICA[1])).toBe(false);
  });

  it("sábado y domingo son jornada acumulada (los mismos tres turnos)", () => {
    expect(esJornadaAcumulada("2026-12-12")).toBe(true);
    expect(esJornadaAcumulada("2026-12-13")).toBe(true);
    expect(esJornadaAcumulada("2026-12-14")).toBe(false);
  });

  it("la de 01:00 es del nocturno del día anterior; entre 07:00 y 08:00 no hay turno", () => {
    expect(ubicarHora("2026-12-15", "01:00", TURNOS_DE_FABRICA)).toEqual({
      fecha: "2026-12-14",
      minuto: 1500,
      turno: "nocturno",
    });
    expect(ubicarHora("2026-12-15", "07:30", TURNOS_DE_FABRICA)).toEqual({
      fecha: "2026-12-15",
      minuto: 450,
      turno: null,
    });
    expect(ubicarHora("2026-12-15", "14:00", TURNOS_DE_FABRICA).turno).toBe("vespertino");
  });
});

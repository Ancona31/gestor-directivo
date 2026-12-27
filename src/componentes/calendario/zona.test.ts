import { describe, expect, it } from "vitest";
import { ZONA_HORARIA } from "@/lib/dominio/fechas";
import {
  ahoraCalendario,
  desdeCalendario,
  fechaDesdeCalendario,
  haciaCalendario,
  instanteDeParedEn,
} from "./zona";

const MERIDA = ZONA_HORARIA;

describe("haciaCalendario", () => {
  it("un instante se pinta a la hora de Mérida, venga en la zona que venga", () => {
    expect(haciaCalendario("2026-12-01T14:00:00Z", false, MERIDA)).toBe("2026-12-01T08:00:00");
    expect(haciaCalendario("2026-12-01T08:00:00-06:00", false, MERIDA)).toBe("2026-12-01T08:00:00");
    expect(haciaCalendario("2026-12-01T23:00:00+09:00", false, MERIDA)).toBe("2026-12-01T08:00:00");
    expect(haciaCalendario("2026-12-01T15:00:00+01:00", false, MERIDA)).toBe("2026-12-01T08:00:00");
  });

  it("cruza el día cuando toca", () => {
    expect(haciaCalendario("2026-12-01T03:00:00Z", false, MERIDA)).toBe("2026-11-30T21:00:00");
  });

  it("todo el día pasa la fecha tal cual", () => {
    expect(haciaCalendario("2026-12-01", true, MERIDA)).toBe("2026-12-01");
  });

  it("rechaza horas sin zona y fechas mal formadas", () => {
    expect(() => haciaCalendario("2026-12-01T08:00:00", false, MERIDA)).toThrow(/sin zona/);
    expect(() => haciaCalendario("2026-12-01T08:00:00Z", true, MERIDA)).toThrow();
    expect(() => haciaCalendario("mañana+00:00", false, MERIDA)).toThrow();
  });
});

describe("desdeCalendario", () => {
  it("devuelve instantes UTC con zona para lo que tiene hora", () => {
    // FullCalendar en UTC: 08:00 "UTC" es 08:00 de Mérida = 14:00Z.
    expect(desdeCalendario(new Date("2026-12-01T08:00:00Z"), false, MERIDA)).toBe(
      "2026-12-01T14:00:00.000Z",
    );
    expect(desdeCalendario(new Date("2026-12-01T20:30:00Z"), false, MERIDA)).toBe(
      "2026-12-02T02:30:00.000Z",
    );
  });

  it("devuelve la fecha de Mérida para todo el día", () => {
    expect(desdeCalendario(new Date("2026-12-01T00:00:00Z"), true, MERIDA)).toBe("2026-12-01");
    expect(fechaDesdeCalendario(new Date("2026-12-01T22:00:00Z"))).toBe("2026-12-01");
  });

  it("ida y vuelta conserva el instante", () => {
    const original = "2026-12-01T14:00:00.000Z";
    const fc = new Date(`${haciaCalendario(original, false, MERIDA)}Z`);
    expect(desdeCalendario(fc, false, MERIDA)).toBe(original);
  });
});

describe("ahora y hoy", () => {
  // 05:30Z del 1-dic = 23:30 del 30-nov en Mérida; en Tokio ya es 1-dic.
  const ahora = new Date("2026-12-01T05:30:00Z");

  it("el ahora de FullCalendar es la hora de pared de Mérida", () => {
    expect(ahoraCalendario(ahora, MERIDA)).toBe("2026-11-30T23:30:00");
    expect(ahoraCalendario(ahora, MERIDA, "2026-12-04")).toBe("2026-12-04T23:30:00");
  });

  it("instanteDeParedEn convierte inicio de turno a instante", () => {
    expect(instanteDeParedEn("2026-12-01", "14:00", MERIDA)).toBe("2026-12-01T20:00:00.000Z");
  });
});

describe("un hospital en otra zona", () => {
  const TIJUANA = "America/Tijuana"; // UTC−8 en invierno y UTC−7 en verano

  it("pinta y devuelve su propia hora, también con horario de verano", () => {
    expect(haciaCalendario("2026-12-01T14:00:00Z", false, TIJUANA)).toBe("2026-12-01T06:00:00");
    expect(haciaCalendario("2026-07-01T14:00:00Z", false, TIJUANA)).toBe("2026-07-01T07:00:00");
    expect(desdeCalendario(new Date("2026-07-01T07:00:00Z"), false, TIJUANA)).toBe(
      "2026-07-01T14:00:00.000Z",
    );
    expect(instanteDeParedEn("2026-12-01", "14:00", TIJUANA)).toBe("2026-12-01T22:00:00.000Z");
  });

  it("su ahora puede ser todavía el día anterior", () => {
    expect(ahoraCalendario(new Date("2026-12-02T06:30:00Z"), TIJUANA)).toBe("2026-12-01T22:30:00");
  });
});

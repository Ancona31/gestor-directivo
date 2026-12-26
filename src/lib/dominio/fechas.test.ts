import { describe, expect, it } from "vitest";
import {
  diaDeGuardiaEn,
  diasNaturales,
  diasNaturalesEn,
  fechaBitacora,
  fechaEn,
  fechaHoraEn,
  fechaHoraMerida,
  fechaMerida,
  instanteDesdePared,
  instanteDesdeParedMerida,
  paredEn,
  paredMerida,
} from "./fechas";

const CENTRO = "America/Mexico_City"; // UTC−6 todo el año
const TIJUANA = "America/Tijuana"; // UTC−8; UTC−7 del 14-mar al 7-nov de 2027
const CANCUN = "America/Cancun"; // UTC−5 todo el año
const z = (iso: string) => new Date(iso);

describe("la hora de cada hospital", () => {
  it("la medianoche de cada uno", () => {
    for (const [zona, invierno, verano] of [
      [CENTRO, "2026-12-01T06:00:00Z", "2026-07-01T06:00:00Z"],
      [TIJUANA, "2026-12-01T08:00:00Z", "2026-07-01T07:00:00Z"],
      [CANCUN, "2026-12-01T05:00:00Z", "2026-07-01T05:00:00Z"],
    ]) {
      const antes = (iso: string) => new Date(Date.parse(iso) - 1000);
      expect(fechaEn(z(invierno), zona)).toBe("2026-12-01");
      expect(fechaEn(antes(invierno), zona)).toBe("2026-11-30");
      expect(fechaEn(z(verano), zona)).toBe("2026-07-01");
      expect(fechaEn(antes(verano), zona)).toBe("2026-06-30");
      expect(instanteDesdePared("2026-12-01", zona)).toEqual(z(invierno));
      expect(instanteDesdePared("2026-07-01", zona)).toEqual(z(verano));
    }
  });

  it("el mismo instante se lee con la hora de cada uno", () => {
    const t = z("2026-12-01T06:30:00Z");
    expect(fechaHoraEn(t, CENTRO)).toBe("01/12/2026 00:30");
    expect(fechaHoraEn(t, TIJUANA)).toBe("30/11/2026 22:30");
    expect(fechaHoraEn(t, CANCUN)).toBe("01/12/2026 01:30");
    expect(paredEn(t, TIJUANA)).toBe("2026-11-30T22:30:00");
  });

  it("la hora que se teclea regresa igual al leerla", () => {
    for (const zona of [CENTRO, TIJUANA, CANCUN])
      for (const pared of ["2026-12-01T12:30:00", "2026-07-01T23:59:00", "2027-11-07T06:30:00"])
        expect(paredEn(instanteDesdePared(pared, zona), zona)).toBe(pared);
    expect(instanteDesdePared("2026-12-01T10:30", TIJUANA)).toEqual(z("2026-12-01T18:30:00Z"));
    expect(instanteDesdePared("2026-07-01T10:30", TIJUANA)).toEqual(z("2026-07-01T17:30:00Z"));
  });

  it("los dos cambios de horario: la hora que no existe y la que ocurre dos veces", () => {
    // 14-mar: de las 01:59 a las 03:00. 7-nov: de la 01:59 otra vez a la 01:00.
    expect(paredEn(z("2027-03-14T09:59:59Z"), TIJUANA)).toBe("2027-03-14T01:59:59");
    expect(paredEn(z("2027-03-14T10:00:00Z"), TIJUANA)).toBe("2027-03-14T03:00:00");
    expect(instanteDesdePared("2027-03-14T02:30", TIJUANA)).toEqual(z("2027-03-14T10:30:00Z"));
    expect(paredEn(z("2027-11-07T08:30:00Z"), TIJUANA)).toBe("2027-11-07T01:30:00");
    expect(paredEn(z("2027-11-07T09:30:00Z"), TIJUANA)).toBe("2027-11-07T01:30:00");
    expect(instanteDesdePared("2027-11-07T01:30", TIJUANA)).toEqual(z("2027-11-07T08:30:00Z"));
    expect(instanteDesdePared("2027-11-07T02:00", TIJUANA)).toEqual(z("2027-11-07T10:00:00Z"));
  });

  it("la guardia cambia a las 07:00 de cada uno, también los días del cambio de horario", () => {
    for (const [zona, corte] of [
      [CENTRO, "2026-12-01T13:00:00Z"],
      [TIJUANA, "2026-12-01T15:00:00Z"],
      [CANCUN, "2026-12-01T12:00:00Z"],
    ]) {
      expect(diaDeGuardiaEn(z(corte), zona)).toBe("2026-12-01");
      expect(diaDeGuardiaEn(new Date(Date.parse(corte) - 1000), zona)).toBe("2026-11-30");
    }
    expect(diaDeGuardiaEn(z("2027-03-14T14:30:00Z"), TIJUANA)).toBe("2027-03-14"); // 07:30
    expect(diaDeGuardiaEn(z("2027-03-14T13:59:00Z"), TIJUANA)).toBe("2027-03-13"); // 06:59
    expect(diaDeGuardiaEn(z("2027-11-07T14:30:00Z"), TIJUANA)).toBe("2027-11-06"); // 06:30
    expect(diaDeGuardiaEn(z("2027-11-07T15:00:00Z"), TIJUANA)).toBe("2027-11-07"); // 07:00
    expect(diaDeGuardiaEn(z("2027-01-01T08:30:00Z"), TIJUANA)).toBe("2026-12-31");
  });

  it("los días se cuentan por el calendario de cada uno", () => {
    const [desde, hasta] = [z("2026-12-01T05:30:00Z"), z("2026-12-01T07:30:00Z")];
    expect(diasNaturalesEn(desde, hasta, CENTRO)).toBe(1);
    expect(diasNaturalesEn(desde, hasta, TIJUANA)).toBe(0);
    // Del 13 al 15 de marzo hay 47 horas y son dos días.
    expect(diasNaturalesEn(z("2027-03-13T08:00:00Z"), z("2027-03-15T07:00:00Z"), TIJUANA)).toBe(2);
  });

  it("sin zona, con una que no existe o con una hora mal escrita, falla", () => {
    const t = z("2026-12-01T06:30:00Z");
    for (const zona of ["", undefined as never, "Marte/Olimpo"]) {
      expect(() => fechaEn(t, zona)).toThrow(RangeError);
      expect(() => instanteDesdePared("2026-12-01", zona)).toThrow(RangeError);
    }
    expect(() => instanteDesdePared("1/12/2026", CENTRO)).toThrow("Hora de pared inválida");
  });
});

// 13:00 UTC = 07:00 en Mérida
describe("fechas de Mérida", () => {
  it("convierte a la fecha local", () => {
    expect(fechaMerida(new Date("2026-01-24T05:59:00Z"))).toBe("2026-01-23");
    expect(fechaMerida(new Date("2026-01-24T06:00:00Z"))).toBe("2026-01-24");
  });

  it("corta la bitácora a las 07:00", () => {
    expect(fechaBitacora(new Date("2026-01-24T12:59:59Z"))).toBe("2026-01-23");
    expect(fechaBitacora(new Date("2026-01-24T13:00:00Z"))).toBe("2026-01-24");
  });

  it("la bitácora cruza el cambio de mes y de año", () => {
    expect(fechaBitacora(new Date("2026-03-01T08:00:00Z"))).toBe("2026-02-28");
    expect(fechaBitacora(new Date("2027-01-01T08:00:00Z"))).toBe("2026-12-31");
  });

  it("cuenta días naturales, no periodos de 24 horas", () => {
    const ingreso = new Date("2026-01-23T05:30:00Z"); // 22-ene 23:30 Mérida
    expect(diasNaturales(ingreso, new Date("2026-01-23T07:00:00Z"))).toBe(1);
    expect(diasNaturales(ingreso, ingreso)).toBe(0);
  });

  it("formatea fecha y hora legibles en Mérida", () => {
    expect(fechaHoraMerida(new Date("2026-01-24T05:59:00Z"))).toBe("23/01/2026 23:59");
    expect(fechaHoraMerida(new Date("2027-01-01T06:05:00Z"))).toBe("01/01/2027 00:05");
  });
});

describe("hora de pared de Mérida", () => {
  it("un instante se pinta en hora de Mérida (UTC−6), cruzando el día", () => {
    expect(paredMerida(new Date("2026-12-01T14:00:00Z"))).toBe("2026-12-01T08:00:00");
    expect(paredMerida(new Date("2026-12-01T03:30:00Z"))).toBe("2026-11-30T21:30:00");
    expect(paredMerida(new Date("2026-12-01T08:00:00+09:00"))).toBe("2026-11-30T17:00:00");
  });

  it("la hora de pared vuelve al mismo instante", () => {
    expect(instanteDesdeParedMerida("2026-12-01T08:00:00").toISOString()).toBe(
      "2026-12-01T14:00:00.000Z",
    );
    expect(instanteDesdeParedMerida("2026-12-01T20:15").toISOString()).toBe(
      "2026-12-02T02:15:00.000Z",
    );
    expect(instanteDesdeParedMerida("2026-12-01").toISOString()).toBe("2026-12-01T06:00:00.000Z");
    const i = new Date("2027-01-01T05:59:00Z");
    expect(instanteDesdeParedMerida(paredMerida(i)).getTime()).toBe(i.getTime());
  });

  it("rechaza formatos ambiguos", () => {
    expect(() => instanteDesdeParedMerida("1/12/2026 08:00")).toThrow();
  });
});

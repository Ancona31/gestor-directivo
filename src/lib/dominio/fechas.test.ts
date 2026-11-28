import { describe, expect, it } from "vitest";
import { diasNaturales, fechaBitacora, fechaHoraMerida, fechaMerida } from "./fechas";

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

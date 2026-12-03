import { describe, expect, it } from "vitest";
import {
  claveQuincena,
  finQuincena,
  inicioQuincena,
  quincenaAnterior,
  quincenaDe,
  quincenaSiguiente,
} from "./quincenas";

describe("quincenas", () => {
  it("el 15 cierra la primera y el 16 abre la segunda", () => {
    expect(quincenaDe("2026-03-01")).toEqual({ anio: 2026, mes: 3, numero: 1 });
    expect(quincenaDe("2026-03-15")).toEqual({ anio: 2026, mes: 3, numero: 1 });
    expect(quincenaDe("2026-03-16")).toEqual({ anio: 2026, mes: 3, numero: 2 });
    expect(quincenaDe("2026-03-31")).toEqual({ anio: 2026, mes: 3, numero: 2 });
  });

  it("la segunda termina el último día real del mes", () => {
    expect(finQuincena({ anio: 2026, mes: 2, numero: 2 })).toBe("2026-02-28");
    expect(finQuincena({ anio: 2028, mes: 2, numero: 2 })).toBe("2028-02-29");
    expect(finQuincena({ anio: 2026, mes: 4, numero: 2 })).toBe("2026-04-30");
    expect(finQuincena({ anio: 2026, mes: 12, numero: 2 })).toBe("2026-12-31");
    expect(finQuincena({ anio: 2026, mes: 2, numero: 1 })).toBe("2026-02-15");
    expect(inicioQuincena({ anio: 2026, mes: 2, numero: 1 })).toBe("2026-02-01");
    expect(inicioQuincena({ anio: 2026, mes: 2, numero: 2 })).toBe("2026-02-16");
  });

  it("siguiente y anterior cruzan mes y año", () => {
    expect(quincenaSiguiente({ anio: 2026, mes: 5, numero: 1 })).toEqual({
      anio: 2026,
      mes: 5,
      numero: 2,
    });
    expect(quincenaSiguiente({ anio: 2026, mes: 5, numero: 2 })).toEqual({
      anio: 2026,
      mes: 6,
      numero: 1,
    });
    expect(quincenaSiguiente({ anio: 2026, mes: 12, numero: 2 })).toEqual({
      anio: 2027,
      mes: 1,
      numero: 1,
    });
    expect(quincenaAnterior({ anio: 2027, mes: 1, numero: 1 })).toEqual({
      anio: 2026,
      mes: 12,
      numero: 2,
    });
    expect(quincenaAnterior({ anio: 2026, mes: 6, numero: 2 })).toEqual({
      anio: 2026,
      mes: 6,
      numero: 1,
    });
  });

  it("24 quincenas consecutivas son contiguas y sin huecos", () => {
    let q = quincenaDe("2026-01-01");
    for (let i = 0; i < 24; i++) {
      const sig = quincenaSiguiente(q);
      const diaDespues = new Date(Date.parse(finQuincena(q)) + 86_400_000)
        .toISOString()
        .slice(0, 10);
      expect(inicioQuincena(sig)).toBe(diaDespues);
      expect(quincenaAnterior(sig)).toEqual(q);
      q = sig;
    }
    expect(q).toEqual({ anio: 2027, mes: 1, numero: 1 });
  });

  it("un instante usa la fecha de Mérida", () => {
    // 16-mar 05:00 UTC = 15-mar 23:00 en Mérida
    expect(quincenaDe(new Date("2026-03-16T05:00:00Z")).numero).toBe(1);
    expect(quincenaDe(new Date("2026-03-16T06:00:00Z")).numero).toBe(2);
    // 1-ene 03:00 UTC sigue siendo 31-dic en Mérida
    expect(quincenaDe(new Date("2027-01-01T03:00:00Z"))).toEqual({
      anio: 2026,
      mes: 12,
      numero: 2,
    });
  });

  it("clave ordenable", () => {
    expect(claveQuincena({ anio: 2026, mes: 2, numero: 2 })).toBe("2026-02-Q2");
    expect(
      claveQuincena({ anio: 2026, mes: 10, numero: 1 }) >
        claveQuincena({ anio: 2026, mes: 9, numero: 2 }),
    ).toBe(true);
  });

  it("rechaza fechas mal formadas o inexistentes", () => {
    expect(() => quincenaDe("2026-02-30")).toThrow();
    expect(() => quincenaDe("2026-13-01")).toThrow();
    expect(() => quincenaDe("2026-00-10")).toThrow();
    expect(() => quincenaDe("15/03/2026")).toThrow();
  });
});

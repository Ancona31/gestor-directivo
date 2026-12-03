import { describe, expect, it } from "vitest";
import {
  fechaCorta,
  fechaLarga,
  fechaNumerica,
  numero,
  porcentaje,
  sumarDias,
  tituloBitacora,
} from "./formato";

describe("formatos de impresión", () => {
  it("título de bitácora dentro del mes, cruzando mes y cruzando año", () => {
    expect(tituloBitacora("2026-11-27")).toBe("Bitácora del 27 al 28 de noviembre de 2026");
    expect(tituloBitacora("2026-11-30")).toBe(
      "Bitácora del 30 de noviembre al 1 de diciembre de 2026",
    );
    expect(tituloBitacora("2026-12-31")).toBe(
      "Bitácora del 31 de diciembre de 2026 al 1 de enero de 2027",
    );
    expect(tituloBitacora("2028-02-28")).toBe("Bitácora del 28 al 29 de febrero de 2028");
  });

  it("fechas cortas y largas", () => {
    expect(fechaCorta("2026-01-05")).toBe("05/01");
    expect(fechaNumerica("2026-01-05")).toBe("05/01/2026");
    expect(fechaLarga("2026-11-27")).toBe("viernes 27 de noviembre de 2026");
    expect(fechaLarga("2026-11-25")).toBe("miércoles 25 de noviembre de 2026");
    expect(sumarDias("2026-03-01", -1)).toBe("2026-02-28");
    expect(() => fechaCorta("27/11/2026")).toThrow();
  });

  it("números con comas de miles y porcentajes", () => {
    expect(numero(142000)).toBe("142,000");
    expect(numero(1234567.5)).toBe("1,234,567.5");
    expect(numero(9.2, 1)).toBe("9.2");
    expect(numero(999)).toBe("999");
    expect(porcentaje(6, 24)).toBe("25 %");
    expect(porcentaje(1, 3)).toBe("33 %");
    expect(porcentaje(1, 0)).toBe("—");
    expect(porcentaje(1, null)).toBe("—");
  });
});

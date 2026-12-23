import { describe, expect, it } from "vitest";
import { sumarDias, sumarMeses } from "../dia";
import { cubre, destinoDe, rangoALaVista, rangoDeHuella, type VistaMs } from "./periodo";

const dias = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000;

describe("periodo de «Mi servicio»", () => {
  it("la dirección: sin fecha, hoy; el domingo, el lunes; lo inválido no cuenta", () => {
    expect(destinoDe(null, null, "2026-12-23")).toEqual({ vista: "semana", dia: "2026-12-23" });
    expect(destinoDe("mes", null, "2026-12-27")).toEqual({ vista: "mes", dia: "2026-12-28" });
    expect(destinoDe("otra", "ayer", "2026-12-23")).toEqual({ vista: "semana", dia: "2026-12-23" });
    expect(destinoDe("dia", "2027-01-03", "2026-12-23")).toEqual({
      vista: "dia",
      dia: "2027-01-03",
    });
  });

  it("lo que se vigila siempre cubre lo que se ve y no pasa de 62 días", () => {
    for (let d = "2026-01-01"; d < "2028-03-01"; d = sumarDias(d, 1))
      for (const vista of ["dia", "semana", "mes"] as VistaMs[]) {
        const r = rangoDeHuella({ vista, dia: d });
        expect(dias(r.desde, r.hasta)).toBeLessThanOrEqual(62);
        expect(cubre(r, rangoALaVista({ vista, dia: d }))).toBe(true);
        // En el Mes, la carga trae además la semana de ese día.
        expect(cubre(r, rangoALaVista({ vista: "semana", dia: d }))).toBe(true);
      }
  });

  it("dos semanas atrás y seis adelante, sin leer otra huella", () => {
    const r = rangoDeHuella({ vista: "semana", dia: "2026-12-23" });
    const semana = (n: number) =>
      rangoALaVista({ vista: "semana", dia: sumarDias("2026-12-23", 7 * n) });
    for (let n = -2; n <= 6; n++) expect(cubre(r, semana(n))).toBe(true);
    expect(cubre(r, semana(-3))).toBe(false);
    expect(cubre(r, semana(7))).toBe(false);
    const mes = rangoDeHuella({ vista: "mes", dia: "2026-12-23" });
    expect(cubre(mes, rangoALaVista({ vista: "mes", dia: sumarMeses("2026-12-01", 1) }))).toBe(
      true,
    );
    expect(cubre(mes, rangoALaVista({ vista: "mes", dia: sumarMeses("2026-12-01", 2) }))).toBe(
      false,
    );
  });
});

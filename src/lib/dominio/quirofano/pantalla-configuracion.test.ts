import { describe, expect, it } from "vitest";
import { renglonesDeFestivos, type CambioFestivoPantalla } from "./pantalla-configuracion";

describe("festivos en pantalla", () => {
  const cambio = (c: Partial<CambioFestivoPantalla>): CambioFestivoPantalla => ({
    id: "id",
    fecha: "2027-01-01",
    nombre: "",
    cambio: "agregado",
    version: 1,
    deFabrica: false,
    anulado: false,
    ...c,
  });

  it("sin cambios: los trece del contrato de 2027 encendidos, que se apagan con «quitar»", () => {
    const { fabrica, agregados } = renglonesDeFestivos(2027, []);
    expect(fabrica).toHaveLength(12); // 2027 no tiene transmisión del Poder Ejecutivo.
    expect(fabrica.every((r) => r.vigente)).toBe(true);
    expect(fabrica[0]).toMatchObject({
      nombre: "Año nuevo",
      accion: { tipo: "quitar", fecha: "2027-01-01", version: null },
    });
    expect(fabrica.find((r) => r.clave === "constitucion")?.regla).toBe("primer lunes de febrero");
    expect(agregados).toEqual([]);
  });

  it("un festivo de fábrica quitado sale apagado y vuelve anulando el cambio", () => {
    const { fabrica } = renglonesDeFestivos(2027, [
      cambio({ id: "q", fecha: "2027-05-10", cambio: "quitado", version: 3 }),
    ]);
    const madres = fabrica.find((r) => r.fecha === "2027-05-10")!;
    expect(madres.vigente).toBe(false);
    expect(madres.accion).toEqual({ tipo: "anular", id: "q", version: 3 });
  });

  it("la jornada electoral sembrada va con los de fábrica; lo del jefe, aparte", () => {
    const { fabrica, agregados } = renglonesDeFestivos(2027, [
      cambio({
        id: "e",
        fecha: "2027-06-06",
        nombre: "Jornada electoral federal",
        deFabrica: true,
      }),
      cambio({ id: "f1", fecha: "2027-01-06", nombre: "Fumigación", anulado: true, version: 2 }),
      cambio({ id: "f2", fecha: "2027-01-06", nombre: "Fumigación", version: 4 }),
      cambio({ id: "g", fecha: "2027-02-24", nombre: "Pintura", anulado: true, version: 2 }),
      cambio({ id: "x", fecha: "2026-02-24", nombre: "Otro año" }),
    ]);
    expect(fabrica.map((r) => r.fecha)).toContain("2027-06-06");
    expect(fabrica.find((r) => r.fecha === "2027-06-06")?.accion).toEqual({
      tipo: "anular",
      id: "e",
      version: 1,
    });
    expect(agregados.map((r) => [r.fecha, r.vigente])).toEqual([
      ["2027-01-06", true],
      ["2027-02-24", false],
    ]);
    expect(agregados[0].accion).toEqual({ tipo: "anular", id: "f2", version: 4 });
    expect(agregados[1].accion).toEqual({
      tipo: "agregar",
      fecha: "2027-02-24",
      nombre: "Pintura",
    });
  });

  it("2030 trae la transmisión del Poder Ejecutivo", () => {
    expect(renglonesDeFestivos(2030, []).fabrica.some((r) => r.fecha === "2030-10-01")).toBe(true);
  });
});

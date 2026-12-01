import { describe, expect, it } from "vitest";
import { repartirAnchos } from "./censo";
import { COLUMNAS_CENSO_FABRICA, type ColumnaCenso } from "./censo-datos";

const suma = (a: Record<ColumnaCenso, number>, claves: readonly ColumnaCenso[]) =>
  claves.reduce((t, c) => t + a[c], 0);

describe("repartirAnchos (columnas apagadas por el jefe, 0218)", () => {
  it("con las de fábrica no cambia nada", () => {
    const base = repartirAnchos(COLUMNAS_CENSO_FABRICA);
    expect(repartirAnchos(COLUMNAS_CENSO_FABRICA)).toEqual(base);
    expect(repartirAnchos([...COLUMNAS_CENSO_FABRICA, "tipoSangre", "numero"])).toEqual(base);
  });

  it("el ancho de las apagadas va solo a las de texto largo y la hoja queda igual de llena", () => {
    const base = repartirAnchos(COLUMNAS_CENSO_FABRICA);
    const pocas = COLUMNAS_CENSO_FABRICA.filter(
      (c) => c !== "pendientes" && c !== "agregado" && c !== "valoraciones",
    );
    const a = repartirAnchos(pocas);
    // Las angostas conservan su ancho.
    for (const c of ["cama", "nss", "edad", "genero", "ingreso", "diasEstancia"] as const)
      expect(a[c]).toBe(base[c]);
    // Las de texto largo crecen en proporción a su ancho.
    expect(a.diagnostico).toBeGreaterThan(base.diagnostico);
    expect(a.diagnostico / a.nombre).toBeCloseTo(base.diagnostico / base.nombre, 6);
    // El total de las que salen es el mismo que el de fábrica: la tabla reparte igual la hoja.
    expect(suma(a, pocas)).toBeCloseTo(suma(base, COLUMNAS_CENSO_FABRICA), 6);
  });

  it("sin columnas de texto largo, nada que repartir", () => {
    const solo: ColumnaCenso[] = ["cama", "nss", "edad"];
    expect(repartirAnchos(solo)).toEqual(repartirAnchos(COLUMNAS_CENSO_FABRICA));
  });
});

import { describe, expect, it } from "vitest";
import { CASOS_EVALUACION, caeEnEsperado } from "./evaluacion-sugerencias";
import { admiteSugerencias, esProcedimientoQuirurgico } from "./procedimientos-quirurgicos";
import { catalogoCie9DeLaMigracion } from "./pruebas-catalogo-cie9";

const catalogo = catalogoCie9DeLaMigracion();
const quirurgicos = [...catalogo.values()].filter(esProcedimientoQuirurgico);

describe("lista de evaluación de sugerencias", () => {
  it("unas cuarenta frases de nueve especialidades, sin repetir", () => {
    expect(CASOS_EVALUACION.length).toBeGreaterThanOrEqual(40);
    expect(new Set(CASOS_EVALUACION.map((c) => c.especialidad)).size).toBe(9);
    expect(new Set(CASOS_EVALUACION.map((c) => c.frase)).size).toBe(CASOS_EVALUACION.length);
    // Todas llegan a la capa 2 (desde tres letras y sin forma de código).
    expect(CASOS_EVALUACION.filter((c) => !admiteSugerencias(c.frase))).toEqual([]);
    // Las siglas solas, de tres letras, también (pedido del jefe, 17-dic).
    expect(CASOS_EVALUACION.map((c) => c.frase)).toEqual(expect.arrayContaining(["OTB", "LUI"]));
  });

  it("todo lo esperado existe en el catálogo y es quirúrgico", () => {
    const malos: string[] = [];
    for (const c of CASOS_EVALUACION) {
      expect(c.esperado.length).toBeGreaterThan(0);
      for (const e of c.esperado) {
        const fila = catalogo.get(e);
        const ok =
          fila && fila.valido
            ? esProcedimientoQuirurgico(fila)
            : // Categoría: al menos un código quirúrgico debajo.
              /^\d{2}\.\d$/.test(e) && quirurgicos.some((q) => q.codigo.startsWith(e));
        if (!ok) malos.push(`${c.frase} → ${e}`);
      }
    }
    expect(malos).toEqual([]);
  });

  it("acierto: código exacto o dentro de la categoría", () => {
    expect(caeEnEsperado("38.59", ["38.5"])).toBe(true);
    expect(caeEnEsperado("51.23", ["51.23"])).toBe(true);
    expect(caeEnEsperado("51.22", ["51.23"])).toBe(false);
  });
});

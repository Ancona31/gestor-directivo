// Los prefijos CIE-9 de los sistemas sugeridos (migración 1274) salen de
// docs/referencias/catalogo-nacional/sistemas-cie9.csv con scripts/material/generar-cie9.mjs: el CSV
// debe tener la forma acordada y los mismos 141 sistemas de sistemas-sugeridos.csv, y la migración
// del repo debe ser exactamente lo que genera el guion.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  PREFIJO,
  PREFIJOS_MAX,
  SALIDA,
  cie9DeCsv,
  generarDesdeRepo,
  generarMigracion,
} from "./generar-cie9.mjs";
import { leerCsv } from "./generar-catalogo.mjs";

const csv = (n) =>
  readFileSync(new URL(`../../docs/referencias/catalogo-nacional/${n}`, import.meta.url), "utf8");

describe("operaciones (CIE-9) de los sistemas sugeridos", () => {
  const cie9 = csv("sistemas-cie9.csv");
  const sugeridos = csv("sistemas-sugeridos.csv");

  it("el CSV tiene las columnas acordadas y la forma de cada prefijo", () => {
    const filas = leerCsv(cie9);
    expect(Object.keys(filas[0])).toEqual(["sistema", "cie9_prefijos", "nota", "revisar"]);
    for (const f of filas) {
      const p = f.cie9_prefijos.split("|");
      expect(p.length).toBeGreaterThan(0);
      expect(p.length).toBeLessThanOrEqual(PREFIJOS_MAX);
      for (const x of p) expect(x).toMatch(/^\d{2}(\.\d{1,2})?$/);
      for (const x of p) expect(x).toMatch(PREFIJO);
      expect(["sí", "no"]).toContain(f.revisar);
    }
  });

  it("trae los mismos 141 sistemas que sistemas-sugeridos.csv, sin repetir", () => {
    const nombres = [...new Set(leerCsv(sugeridos).map((f) => f.sistema))];
    const filas = cie9DeCsv(cie9, sugeridos);
    expect(nombres).toHaveLength(141);
    expect(filas.map((f) => f.sistema)).toEqual(nombres);
    expect(filas.filter((f) => f.revisar)).toHaveLength(20);
  });

  it("propuestas clínicas de muestra", () => {
    const de = (s) => cie9DeCsv(cie9, sugeridos).find((f) => f.sistema === s).prefijos;
    expect(de("DHS")).toContain("79.35");
    expect(de("Cadera total cementada")).toEqual(["81.51"]);
    expect(de("Hombro reverso")).toEqual(["81.88"]);
    expect(de("TLIF")).toContain("81.08");
  });

  it("la migración 1274 del repo coincide con lo que genera el guion", () => {
    const generada = generarDesdeRepo();
    expect(readFileSync(SALIDA, "utf8")).toBe(generada);
    expect(generarDesdeRepo()).toBe(generada);
    expect(generada).toContain("and cardinality(s.cie9_prefijos) = 0;");
    expect(generada).toContain("before insert on public.sistemas_material");
    expect(generada).toMatch(/for s in select id from public\.servicios/);
  });

  it("se detiene ante datos rotos", () => {
    const enc = "sistema,cie9_prefijos,nota,revisar\n";
    const sug =
      "sistema,region,para,tipo_renglon,clave,juego,nombre_pieza,medida,opcional,seguro,nota\n" +
      "Placa d'Ángel,mano,uso,pieza,060.000.0002,,Placa,,no,sí,\n";
    const ok = enc + "Placa d'Ángel,79.33|79.13,Nota,no\n";
    expect(generarMigracion(ok, sug)).toContain("('Placa d''Ángel', '{79.33,79.13}'::text[])");
    expect(() => generarMigracion(enc + "Placa d'Ángel,793,Nota,no\n", sug)).toThrow(/forma/);
    expect(() => generarMigracion(enc + "Placa d'Ángel,79.3|79.3,Nota,no\n", sug)).toThrow(
      /repetido/,
    );
    expect(() => generarMigracion(enc + "Otra,79.3,Nota,no\n", sug)).toThrow(/desconocido/);
    expect(() => generarMigracion(enc, sug)).toThrow(/Faltan/);
    expect(() => generarMigracion(enc + "Placa d'Ángel,79.3,Nota,quizá\n", sug)).toThrow(/revisar/);
    const muchos = Array.from({ length: 21 }, (_, i) => `79.${i}`).join("|");
    expect(() => generarMigracion(enc + `Placa d'Ángel,${muchos},Nota,no\n`, sug)).toThrow(
      /prefijos/,
    );
  });
});

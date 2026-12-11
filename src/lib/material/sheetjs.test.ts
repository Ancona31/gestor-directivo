import { describe, expect, it } from "vitest";
import { leerRenglones, proponerLectura } from "./excel";
import { esNombreDeExcel, finDeRango, libroDeSheetJS, SHEETJS_URL } from "./sheetjs";

/**
 * Doble de SheetJS: un libro con la forma que devuelve XLSX.read (celdas por dirección, «!ref»,
 * «!merges» y Workbook.Sheets[i].Hidden). El SheetJS real se carga del CDN en el navegador; aquí
 * no hay red. Datos inventados.
 */
const libro = {
  SheetNames: ["Resumen", "Anexo"],
  Workbook: { Sheets: [{ Hidden: 1 }, { Hidden: 0 }] },
  Sheets: {
    Resumen: { "!ref": "A1:B2", A1: { v: "Nada" } },
    Anexo: {
      "!ref": "A1:F5",
      "!merges": [{ s: { r: 0, c: 0 }, e: { r: 0, c: 5 } }],
      A1: { v: "ANEXO DE PRUEBA" },
      A2: { v: "SISTEMA" },
      B2: { v: "GRUPO" },
      C2: { v: "GENÉRICO" },
      D2: { v: "ESPECÍFICO" },
      E2: { v: "DESCRIPCIÓN" },
      F2: { v: "PRECIO UNITARIO" },
      A3: { v: "Placas 3.5" },
      B3: { v: 60 },
      C3: { v: 725 },
      D3: { v: 1642 },
      E3: { v: "Placas rectas" },
      F3: { v: 1100 },
      A5: { v: "TOTAL" },
      F5: { v: 1100 },
    },
  },
};

describe("del libro de SheetJS a tablas de celdas", () => {
  it("convierte hojas, ocultas y combinadas", () => {
    const l = libroDeSheetJS(libro);
    expect(l.hojas.map((h) => [h.nombre, h.oculta])).toEqual([
      ["Resumen", true],
      ["Anexo", false],
    ]);
    expect(l.hojas[1].filas[2]).toEqual(["Placas 3.5", 60, 725, 1642, "Placas rectas", 1100]);
    expect(l.hojas[1].filas[3]).toEqual([]);
    expect(l.hojas[1].combinadas).toEqual([{ r0: 0, c0: 0, r1: 0, c1: 5 }]);
  });

  it("y el lector lo entiende", () => {
    const l = libroDeSheetJS(libro);
    const lect = proponerLectura(l)!;
    expect(lect.hoja).toBe(1);
    const r = leerRenglones(l, lect);
    expect(r.renglones.map((x) => [x.clave, x.precio, x.grupo])).toEqual([
      ["060.725.1642", 1100, "Placas 3.5"],
    ]);
    expect(r.filaTotales).toBe(5);
  });

  it("rangos, nombres y CDN con versión fija", () => {
    expect(finDeRango("B3:M240")).toEqual({ r: 239, c: 12 });
    expect(finDeRango("A1")).toEqual({ r: 0, c: 0 });
    expect(finDeRango(undefined)).toBeNull();
    expect(esNombreDeExcel("Anexo.XLSX")).toBe(true);
    expect(esNombreDeExcel("anexo.pdf")).toBe(false);
    expect(SHEETJS_URL).toMatch(/^https:\/\/cdn\.sheetjs\.com\/xlsx-\d+\.\d+\.\d+\//);
  });
});

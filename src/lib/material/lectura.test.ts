import { describe, expect, it } from "vitest";
import { categoriasDeFilas, equivalentesDe, fichaDeFila, resultadoDeFila } from "./lectura";

describe("lecturas del catálogo de claves", () => {
  it("lee un resultado de búsqueda", () => {
    expect(
      resultadoDeFila({
        clave: "060.899.1808",
        nombre_corto: "Tornillo cortical 4.5",
        categoria: "Tornillos y rondanas",
        tipo: "tornillo",
        descripcion: "Longitud: de 14.0 mm a 94.0 mm.",
        por_revisar: false,
        excluida: false,
        oculta: false,
        relevancia: 4.2,
      }),
    ).toEqual({
      clave: "060.899.1808",
      nombreCorto: "Tornillo cortical 4.5",
      categoria: "Tornillos y rondanas",
      tipo: "tornillo",
      descripcion: "Longitud: de 14.0 mm a 94.0 mm.",
      porRevisar: false,
      excluida: false,
      oculta: false,
    });
  });

  it("lee la ficha con sus equivalentes, sin inventar lo que falta", () => {
    const f = fichaDeFila({
      clave: "060.899.1808",
      nombre_corto: "Cortical grande",
      nombre_corto_fabrica: "Tornillo cortical 4.5",
      otros_nombres: ["tornillo 4.5", 7],
      otros_nombres_fabrica: null,
      nombre_propio: true,
      otros_propios: false,
      descripcion_completa: "Tornillo cortical…",
      categoria: "Tornillos y rondanas",
      seccion: "Tornillos",
      unidad_medida: null,
      pagina: 33,
      por_revisar: true,
      nota_nombre: "",
      edicion: "2025-12-30",
      excluida_en: null,
      oculta: false,
      version: 3,
      equivalentes: [{ clave: "060.899.0370", nombre_corto: "Esponjosa 4.0" }, { nada: 1 }],
    });
    expect(f.otrosNombres).toEqual(["tornillo 4.5"]);
    expect(f.otrosNombresFabrica).toEqual([]);
    expect(f.notaNombre).toBeNull();
    expect(f.version).toBe(3);
    expect(f.equivalentes).toEqual([{ clave: "060.899.0370", nombreCorto: "Esponjosa 4.0" }]);
  });

  it("acepta equivalentes vacíos o ausentes", () => {
    expect(equivalentesDe(null)).toEqual([]);
    expect(equivalentesDe("[]")).toEqual([]);
  });

  it("ordena las categorías como la maqueta y rellena las que falten", () => {
    const c = categoriasDeFilas([
      { categoria: "Columna", claves: 72, orden: 6 },
      { categoria: "Placas", claves: 65, orden: 1 },
      { categoria: "Otra cosa", claves: 9 },
    ]);
    expect(c).toHaveLength(15);
    expect(c[0]).toEqual({ categoria: "Propias del servicio", claves: 0 });
    expect(c[1]).toEqual({ categoria: "Placas", claves: 65 });
    expect(c[6]).toEqual({ categoria: "Columna", claves: 72 });
    expect(c[2].claves).toBe(0);
  });
});

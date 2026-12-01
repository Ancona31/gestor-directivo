import { describe, expect, it } from "vitest";
import { COLUMNAS_CENSO_FABRICA } from "@/lib/pdf/plantillas/censo-datos";
import {
  COLUMNAS_ORDENABLES,
  columnasDelImpreso,
  esOrdenDeFabrica,
  moverA,
  moverEntreVisibles,
  moverUnLugar,
  normalizarOrden,
  ordenarSegun,
} from "./columnas";

describe("orden de columnas del censo", () => {
  it("fábrica: NSS, agregado, nombre, edad y lo demás como estaba; sin la cama", () => {
    expect(COLUMNAS_ORDENABLES.slice(0, 4)).toEqual(["nss", "agregado", "nombre", "edad"]);
    expect(COLUMNAS_ORDENABLES).not.toContain("cama");
    expect(esOrdenDeFabrica(normalizarOrden(null))).toBe(true);
  });

  it("normaliza lo que venga: quita desconocidas y repetidas y completa en orden de fábrica", () => {
    const o = normalizarOrden(["nombre", "cama", "nombre", 3, "inventada", "nss"]);
    expect(o.slice(0, 3)).toEqual(["nombre", "nss", "agregado"]);
    expect(o).toHaveLength(COLUMNAS_ORDENABLES.length);
    expect(new Set(o).size).toBe(o.length);
    expect(normalizarOrden("x")).toEqual([...COLUMNAS_ORDENABLES]);
  });

  it("mueve a una posición y un lugar (con topes)", () => {
    expect(moverA(["a", "b", "c"], "a", 2)).toEqual(["b", "c", "a"]);
    expect(moverA(["a", "b", "c"], "c", 0)).toEqual(["c", "a", "b"]);
    expect(moverA(["a", "b", "c"], "z" as "a", 0)).toEqual(["a", "b", "c"]);
    expect(moverUnLugar(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
    expect(moverUnLugar(["a", "b", "c"], "a", -1)).toEqual(["a", "b", "c"]);
    expect(moverUnLugar(["a", "b", "c"], "c", 1)).toEqual(["a", "b", "c"]);
  });

  it("al mover entre visibles, las ocultas no se mueven entre sí", () => {
    // b está oculta: mover d antes de c la deja junto a c, después de b.
    const orden = ["a", "b", "c", "d"];
    expect(moverEntreVisibles(orden, ["a", "c", "d"], "d", 1)).toEqual(["a", "b", "d", "c"]);
    // A la primera posición: antes de la primera visible.
    expect(moverEntreVisibles(orden, ["a", "c", "d"], "d", 0)).toEqual(["d", "a", "b", "c"]);
    // A la última: después de la última visible.
    expect(moverEntreVisibles(orden, ["a", "c", "d"], "a", 2)).toEqual(["b", "c", "d", "a"]);
  });

  it("ordena columnas por el orden del servicio; las que no están, al final en su orden", () => {
    const cols = [{ clave: "cama" }, { clave: "x" }, { clave: "nss" }, { clave: "nombre" }];
    expect(ordenarSegun(cols, ["nombre", "nss"]).map((c) => c.clave)).toEqual([
      "nombre",
      "nss",
      "cama",
      "x",
    ]);
  });

  it("el impreso lleva la cama primero y todas las columnas en el orden del jefe", () => {
    expect(columnasDelImpreso([]).slice(0, 7)).toEqual([
      "cama",
      "nss",
      "agregado",
      "nombre",
      "edad",
      "genero",
      "numero",
    ]);
    const c = columnasDelImpreso(["diagnostico", "labs", "nombre"]);
    expect(c.slice(0, 4)).toEqual(["cama", "diagnostico", "laboratorios", "nombre"]);
    // Hb y laboratorios comparten la celda impresa: una sola vez.
    expect(c.filter((x) => x === "laboratorios")).toHaveLength(1);
    expect(c).toContain("valoraciones");
  });

  it("el impreso de fábrica es el de la plantilla", () => {
    expect(columnasDelImpreso(COLUMNAS_ORDENABLES)).toEqual([...COLUMNAS_CENSO_FABRICA]);
  });
});

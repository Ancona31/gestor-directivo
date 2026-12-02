import { describe, expect, it } from "vitest";
import { COLUMNAS_CENSO_FABRICA } from "@/lib/pdf/plantillas/censo-datos";
import {
  COLUMNAS_ORDENABLES,
  alternarApagada,
  columnasDelImpreso,
  esOrdenDeFabrica,
  moverA,
  moverEntreVisibles,
  moverUnLugar,
  normalizarApagadas,
  normalizarOrden,
  ordenarSegun,
  sonApagadasDeFabrica,
} from "./columnas";

describe("orden de columnas del censo", () => {
  it("fábrica (0350): nombre, diagnóstico, estado, pendientes, médico y lo demás; sin la cama", () => {
    expect(COLUMNAS_ORDENABLES.slice(0, 5)).toEqual([
      "nombre",
      "diagnostico",
      "estado",
      "pendientes",
      "medico",
    ]);
    expect(COLUMNAS_ORDENABLES).not.toContain("cama");
    expect(esOrdenDeFabrica(normalizarOrden(null))).toBe(true);
  });

  it("normaliza lo que venga: quita desconocidas y repetidas y completa en orden de fábrica", () => {
    const o = normalizarOrden(["nombre", "cama", "nombre", 3, "inventada", "nss"]);
    expect(o.slice(0, 3)).toEqual(["nombre", "nss", "diagnostico"]);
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

  it("el impreso lleva la cama primero y las columnas prendidas en el orden del jefe", () => {
    // «#» va apagada de fábrica (decisión del 1 dic): no sale.
    expect(columnasDelImpreso([]).slice(0, 7)).toEqual([
      "cama",
      "nombre",
      "diagnostico",
      "estado",
      "pendientes",
      "medico",
      "nss",
    ]);
    expect(columnasDelImpreso([])).not.toContain("numero");
    // Prendida por el jefe, sale en su lugar.
    expect(columnasDelImpreso([], []).slice(0, 11)).toContain("numero");
    const c = columnasDelImpreso(["diagnostico", "labs", "nombre"]);
    expect(c.slice(0, 4)).toEqual(["cama", "diagnostico", "laboratorios", "nombre"]);
    // Hb y laboratorios comparten la celda impresa: una sola vez.
    expect(c.filter((x) => x === "laboratorios")).toHaveLength(1);
    expect(c).toContain("valoraciones");
  });

  it("el impreso sale sin las columnas que el jefe apagó (las de cada pantalla no cuentan)", () => {
    const c = columnasDelImpreso(["diagnostico", "nombre"], ["agregado", "pendientes", "hb"]);
    expect(c).not.toContain("agregado");
    expect(c).not.toContain("pendientes");
    // Hb apagada pero laboratorios prendida: la celda «Laboratorios» sigue.
    expect(c).toContain("laboratorios");
    expect(columnasDelImpreso([], ["hb", "labs"])).not.toContain("laboratorios");
    expect(c.slice(0, 3)).toEqual(["cama", "diagnostico", "nombre"]);
  });

  it("el impreso no lleva las colapsadas (punto 19 del 2 dic); la cama y el nombre siempre", () => {
    const c = columnasDelImpreso([], undefined, [
      "diagnostico",
      "pendientes",
      "nss",
      "nombre",
      "cama",
    ]);
    expect(c).not.toContain("diagnostico");
    expect(c).not.toContain("pendientes");
    expect(c).not.toContain("nss");
    expect(c.slice(0, 3)).toEqual(["cama", "nombre", "estado"]);
    // Hb colapsada y laboratorios abierta: la celda sigue; las dos colapsadas, no.
    expect(columnasDelImpreso([], undefined, ["hb"])).toContain("laboratorios");
    expect(columnasDelImpreso([], undefined, ["hb", "labs"])).not.toContain("laboratorios");
    // Sin colapsadas, igual que antes.
    expect(columnasDelImpreso([], undefined, [])).toEqual(columnasDelImpreso([]));
  });

  it("las apagadas: claves conocidas, nombre y NSS nunca, de fábrica solo «#»", () => {
    expect(normalizarApagadas(null)).toEqual(["numero"]);
    expect(normalizarApagadas(["nombre", "nss", "x", "dias", "dias"])).toEqual(["dias"]);
    expect(normalizarApagadas([])).toEqual([]);
    expect(alternarApagada(["numero"], "numero")).toEqual([]);
    expect(alternarApagada([], "pendientes")).toEqual(["pendientes"]);
    expect(alternarApagada([], "nombre")).toEqual([]);
    expect(sonApagadasDeFabrica(["numero"])).toBe(true);
    expect(sonApagadasDeFabrica([])).toBe(false);
  });

  it("el impreso de fábrica es el de la plantilla", () => {
    expect(columnasDelImpreso(COLUMNAS_ORDENABLES)).toEqual([...COLUMNAS_CENSO_FABRICA]);
  });
});

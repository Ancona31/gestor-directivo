import { describe, expect, it } from "vitest";
import {
  abreviaturaValida,
  choqueDeAbreviatura,
  gruposDeServicios,
  normalizarAbreviatura,
  proponerAbreviatura,
  servicioDeLaBase,
} from "./servicios-hospital";

describe("abreviatura (única en el hospital, 2 a 4 letras)", () => {
  it("se normaliza y se valida", () => {
    expect(normalizarAbreviatura(" QX ")).toBe("QX");
    expect(normalizarAbreviatura("tyO")).toBe("TyO");
    expect(normalizarAbreviatura("gín")).toBe("Gin");
    expect(abreviaturaValida("TyO")).toBe(true);
    expect(abreviaturaValida("CEYE")).toBe(true);
    expect(abreviaturaValida("Q")).toBe(false);
    expect(abreviaturaValida("QUIRO")).toBe(false);
    expect(abreviaturaValida("Q1")).toBe(false);
  });

  it("propone como la base (app.abreviatura_libre)", () => {
    expect(proponerAbreviatura("Cirugía A", [])).toBe("CA");
    expect(proponerAbreviatura("Cirugía bariátrica", ["CG"])).toBe("CB");
    expect(proponerAbreviatura("Jefatura de Quirófano", [])).toBe("JQ");
    expect(proponerAbreviatura("Urología", [])).toBe("URO");
    expect(proponerAbreviatura("Urología", ["URO"])).toBe("UR");
    expect(proponerAbreviatura("Urología", ["URO", "UR"])).toBe("UROL");
    expect(proponerAbreviatura("Urología", ["URO", "UR", "UROL"])).toBe("UAA");
    expect(proponerAbreviatura("Cirugía de la mano y del pie", [])).toBe("CMP");
  });

  it("dice con quién choca (solo vivos y no él mismo)", () => {
    const s = [
      { id: "1", nombre: "Jefatura de Quirófano", abreviatura: "QX", quitado: false },
      { id: "2", nombre: "Imagenología", abreviatura: "IMG", quitado: true },
    ];
    expect(choqueDeAbreviatura("qx", s)).toBe("Jefatura de Quirófano");
    expect(choqueDeAbreviatura("QX", s, "1")).toBeNull();
    expect(choqueDeAbreviatura("IMG", s)).toBeNull();
  });
});

describe("catálogo", () => {
  it("dos grupos y lectura de la base", () => {
    const s = servicioDeLaBase({
      id: "1",
      nombre: "Anestesiología",
      abreviatura: "ANE",
      color: 0,
      opera: false,
      de_fabrica: true,
      quitado: false,
      usa_plataforma: false,
      anfitrion: false,
      propio: false,
      version: 1,
    });
    expect(s.deFabrica).toBe(true);
    const g = gruposDeServicios([s, { ...s, id: "2", opera: true }]);
    expect(g.operan.map((x) => x.id)).toEqual(["2"]);
    expect(g.asisten.map((x) => x.id)).toEqual(["1"]);
  });
});

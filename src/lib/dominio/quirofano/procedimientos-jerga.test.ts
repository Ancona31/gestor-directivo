import { describe, expect, it } from "vitest";
import {
  codigosDeJerga,
  columnaEn,
  JERGA,
  MAXIMO_JERGA,
  palabrasParaCandidatos,
  todosLosCodigosDeJerga,
  zonasEn,
} from "./procedimientos-jerga";
import { esProcedimientoQuirurgico } from "./procedimientos-quirurgicos";
import { catalogoCie9DeLaMigracion } from "./pruebas-catalogo-cie9";

const catalogo = catalogoCie9DeLaMigracion();

describe("diccionario del cirujano contra el catálogo cargado (0883)", () => {
  it("todo código que puede proponer existe en cat_cie9, es válido y pasa el filtro quirúrgico", () => {
    const codigos = todosLosCodigosDeJerga();
    expect(codigos.length).toBeGreaterThan(150);
    const faltan = codigos.filter((c) => !catalogo.has(c));
    expect(faltan).toEqual([]);
    const fuera = codigos.filter((c) => !esProcedimientoQuirurgico(catalogo.get(c)!));
    expect(fuera).toEqual([]);
  });

  it("tiene decenas de entradas, con identificador único", () => {
    expect(JERGA.length).toBeGreaterThanOrEqual(80);
    expect(new Set(JERGA.map((e) => e.id)).size).toBe(JERGA.length);
  });

  it.each(JERGA.map((e) => [e.id, e.prueba[0], e.prueba[1]] as const))(
    "%s: «%s» → %s primero",
    (_id, texto, primero) => {
      expect(codigosDeJerga(texto)[0]).toBe(primero);
    },
  );
});

describe("lo que dijo el jefe", () => {
  it("«instrumentación transpedicular de T9 a T11»: fusión dorsal, técnica posterior", () => {
    expect(codigosDeJerga("instrumentación transpedicular de T9 a T11")).toEqual(["81.05"]);
  });

  it("«artrodesis posterior instrumentada»: las tres posteriores, lumbar primero", () => {
    expect(codigosDeJerga("artrodesis posterior instrumentada")).toEqual([
      "81.08",
      "81.05",
      "81.03",
    ]);
  });

  it("«RAFI de radio y cúbito» y «RAFI de radiocúbito»: 79.32", () => {
    expect(codigosDeJerga("RAFI de radio y cúbito")).toEqual(["79.32"]);
    expect(codigosDeJerga("dame el 109 de una RAFI de radiocúbito")).toEqual(["79.32"]);
  });

  it("sin acentos, en mayúsculas o con abreviaturas da lo mismo", () => {
    expect(codigosDeJerga("ORIF RADIO DISTAL")).toEqual(["79.32"]);
    expect(codigosDeJerga("rafi femur")).toEqual(["79.35"]);
    expect(codigosDeJerga("Reducción abierta y fijación interna de fémur")).toEqual(["79.35"]);
  });
});

describe("regiones y niveles", () => {
  it("el nivel vertebral decide cervical, dorsal, lumbar o toracolumbar", () => {
    expect(columnaEn("artrodesis C5-C6")).toBe("cervical");
    expect(columnaEn("artrodesis de T9 a T11")).toBe("dorsal");
    expect(columnaEn("artrodesis L4L5")).toBe("lumbar");
    expect(columnaEn("fijación de T11 a L2")).toBe("toracolumbar");
    expect(columnaEn("artrodesis")).toBe("sin");
    expect(codigosDeJerga("artrodesis T11-L2 transpedicular")).toEqual(["81.05"]);
    expect(codigosDeJerga("artrodesis posterolateral L4-L5")).toEqual(["81.08"]);
  });

  it("las regiones salen en el orden en que se escriben", () => {
    expect(zonasEn("fractura de tibia y peroné")).toEqual(["tibia", "perone"]);
    expect(zonasEn("amputación del dedo del pie")).toEqual(["dedo_pie"]);
  });

  it("la misma región da el código de su esquema (fractura, hueso, articulación)", () => {
    expect(codigosDeJerga("RAFI de rótula")).toEqual(["79.39"]);
    expect(codigosDeJerga("retiro de material de rótula")).toEqual(["78.66"]);
    expect(codigosDeJerga("artroscopia de rodilla")).toEqual(["80.26"]);
    expect(codigosDeJerga("RAFI de cadera")[0]).toBe("79.35");
    expect(codigosDeJerga("artroplastia total de cadera")).toEqual(["81.51"]);
  });

  it("lo específico gana dentro de su grupo y nunca pasa del máximo", () => {
    expect(codigosDeJerga("retiro de prótesis de rodilla")).toEqual(["80.06"]);
    expect(codigosDeJerga("retiro de clavo centromedular de fémur")).toEqual(["78.65"]);
    for (const e of JERGA)
      expect(codigosDeJerga(e.prueba[0]).length).toBeLessThanOrEqual(MAXIMO_JERGA);
  });

  it("lo que no es jerga no inventa nada", () => {
    expect(codigosDeJerga("colecistectomía laparoscópica")).toEqual([]);
    expect(codigosDeJerga("")).toEqual([]);
  });
});

describe("palabras para candidatos amplios", () => {
  it("quita niveles y números y agrega las palabras del catálogo", () => {
    const p = palabrasParaCandidatos("RAFI de radio T9 2024");
    expect(p).toContain("reduccion");
    expect(p).toContain("fijacion");
    expect(p).toContain("radio");
    expect(p).not.toContain("t9");
    expect(p).not.toContain("2024");
  });
});

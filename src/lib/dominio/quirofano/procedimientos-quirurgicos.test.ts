import { describe, expect, it } from "vitest";
import type { OpcionCie } from "./cie";
import { catalogoCie9DeLaMigracion } from "./pruebas-catalogo-cie9";
import {
  BIOPSIAS_EN_QUIROFANO,
  complementoConResto,
  complementoTrasElegir,
  restoParaComplemento,
  normalizarCodigoCie9,
  EXCLUIDOS_PESE_A_Q,
  esDeOrtopedia,
  esProcedimientoQuirurgico,
  ordenarParaQuirofano,
  pideSugerencias,
  traeTodas,
} from "./procedimientos-quirurgicos";

const catalogo = catalogoCie9DeLaMigracion();
const fila = (c: string) => {
  const f = catalogo.get(c);
  if (!f) throw new Error(`${c} no está en el catálogo`);
  return f;
};

describe("regla quirúrgica contra el catálogo cargado (0883)", () => {
  it("lee el catálogo completo de la migración", () => {
    expect(catalogo.size).toBe(4962);
    expect([...catalogo.values()].filter((f) => f.valido)).toHaveLength(3968);
  });

  it("deja 2 726 de 3 968 códigos válidos (salen 1 242)", () => {
    const validos = [...catalogo.values()].filter((f) => f.valido);
    const quedan = validos.filter(esProcedimientoQuirurgico);
    expect(quedan).toHaveLength(2726);
    expect(validos.length - quedan.length).toBe(1242);
  });

  it("fuera: capítulos 87–99 completos, aunque la DGIS marque alguno Q", () => {
    const tardios = [...catalogo.values()].filter(
      (f) => f.valido && Number(f.codigo.slice(0, 2)) >= 87,
    );
    expect(tardios.length).toBeGreaterThan(700);
    expect(tardios.filter(esProcedimientoQuirurgico)).toEqual([]);
    // Radiografía, fisioterapia, radiocirugía: nada.
    for (const c of ["87.44", "88.38", "93.11", "92.30", "95.10", "99.04"]) {
      expect(esProcedimientoQuirurgico(fila(c)), c).toBe(false);
    }
  });

  it("fuera: diagnósticos y terapias dentro de los capítulos quirúrgicos", () => {
    for (const c of ["03.31", "78.85", "83.29", "85.11", "84.41", "00.10", "81.98"]) {
      expect(esProcedimientoQuirurgico(fila(c)), c).toBe(false);
    }
  });

  it("dentro: cirugías de todas las especialidades, no solo ortopedia", () => {
    // Ortopedia, columna, apendicectomía, colecistectomía, cesárea, revascularización, histerectomía.
    for (const c of [
      "79.35",
      "81.51",
      "81.05",
      "03.09",
      "80.6X",
      "47.09",
      "51.23",
      "74.1X",
      "36.11",
      "68.49",
    ]) {
      expect(esProcedimientoQuirurgico(fila(c)), c).toBe(true);
    }
  });

  it("dentro: biopsias abiertas y las óseas, articulares y de tejido blando", () => {
    for (const c of ["77.45", "80.36", "83.21", "85.12", "01.14"]) {
      expect(esProcedimientoQuirurgico(fila(c)), c).toBe(true);
    }
    // La cerrada (aguja) no.
    expect(esProcedimientoQuirurgico(fila("85.11"))).toBe(false);
  });

  it("las listas de excepciones citan códigos reales del tipo que corrigen", () => {
    for (const c of EXCLUIDOS_PESE_A_Q) expect(fila(c).tipo).toBe("Q");
    for (const x of BIOPSIAS_EN_QUIROFANO) {
      const cubiertos = [...catalogo.values()].filter((f) =>
        x.length === 4 ? f.codigo.startsWith(x) && f.valido : f.codigo === x,
      );
      expect(cubiertos.length, x).toBeGreaterThan(0);
      for (const f of cubiertos) expect(f.tipo, f.codigo).toBe("D");
    }
  });

  it("los títulos nunca salen", () => {
    expect(esProcedimientoQuirurgico(fila("79.3"))).toBe(false);
  });
});

describe("orden de Quirófano", () => {
  const op = (codigo: string, descripcion: string, extra: Partial<OpcionCie> = {}): OpcionCie => ({
    codigo,
    descripcion,
    ...extra,
  });

  it("ortopedia con todas las palabras antes que el resto; luego lo que solo se parece", () => {
    const r = ordenarParaQuirofano("reduccion abierta", [
      op("21.71", "Reducción cerrada de fractura nasal"),
      op("76.79", "Otra reducción abierta de fractura facial"),
      op("79.35", "Reducción abierta de fractura con fijación interna, fémur"),
      op("27.0", "Drenaje de cara"),
    ]);
    expect(r.map((o) => o.codigo)).toEqual(["76.79", "79.35", "21.71", "27.0"]);
  });

  it("el diccionario y el servicio van primero; un código tecleado respeta el orden de la base", () => {
    const r = ordenarParaQuirofano("rafi radio", [
      op("79.12", "Reducción cerrada… radio y cúbito"),
      op("79.32", "Reducción abierta… radio y cúbito", { origen: "jerga" }),
      op("79.32", "RAFI radio", { delServicio: true }),
    ]);
    expect(r.map((o) => o.origen ?? (o.delServicio ? "s" : "c"))).toEqual(["jerga", "s", "c"]);
    const porCodigo = [op("79.3", "x"), op("79.35", "y")];
    expect(ordenarParaQuirofano("79.3", porCodigo)).toBe(porCodigo);
  });

  it("ortopedia: 76–84, columna y revisiones de prótesis", () => {
    for (const c of ["79.35", "81.05", "03.09", "00.70", "84.15"])
      expect(esDeOrtopedia(c), c).toBe(true);
    for (const c of ["47.09", "87.44", "04.43"]) expect(esDeOrtopedia(c), c).toBe(false);
  });

  it("todas las palabras: sin acentos y como inicio de palabra", () => {
    expect(
      traeTodas("fémur reduc", "Reducción abierta de fractura con fijación interna, fémur"),
    ).toBe(true);
    expect(traeTodas("rafi radio", "Reducción abierta… radio y cúbito")).toBe(false);
  });
});

describe("cuándo pedir sugerencias solas", () => {
  const op = (codigo: string, descripcion: string, extra: Partial<OpcionCie> = {}): OpcionCie => ({
    codigo,
    descripcion,
    ...extra,
  });

  it("sí: nada útil (sin resultados o solo parecidos)", () => {
    expect(pideSugerencias("liberacion de canal de guyon", [])).toBe(true);
    expect(
      pideSugerencias("liberacion de canal de guyon", [
        op("04.43", "Liberación de túnel carpiano"),
      ]),
    ).toBe(true);
  });

  it("no: el diccionario reconoció algo, o hay dos o más con todas las palabras", () => {
    expect(pideSugerencias("rafi radio", [op("79.32", "x", { origen: "jerga" })])).toBe(false);
    expect(
      pideSugerencias("artroscopia rodilla", [
        op("80.26", "Artroscopia, rodilla"),
        op("80.16", "Otra artrotomía, rodilla", { completa: true }),
      ]),
    ).toBe(false);
  });

  it("no: un código tecleado o algo muy corto", () => {
    expect(pideSugerencias("79.3", [])).toBe(false);
    expect(pideSugerencias("ab", [])).toBe(false);
  });

  it("desde tres letras: las siglas solas («OTB», «LUI», «LCA») sí piden", () => {
    for (const sigla of ["OTB", "LUI", "LCA"]) expect(pideSugerencias(sigla, [])).toBe(true);
    expect(pideSugerencias("o t", [])).toBe(false);
  });

  it("lo que solo se parece por letras no cuenta como buena opción («SAFENECTOMIA»)", () => {
    const parecidas = [
      op("77.59", "Otra bunionectomía", { completa: false }),
      op("83.42", "Otra tendonectomía", { completa: false }),
      op("80.70", "Sinovectomía, sitio no especificado", { completa: false }),
    ];
    expect(pideSugerencias("SAFENECTOMIA", parecidas)).toBe(true);
    // Del servicio, pero solo parecido: tampoco cuenta.
    expect(
      pideSugerencias("SAFENECTOMIA", [
        op("83.42", "Tendonectomía", { delServicio: true, completa: false }),
        ...parecidas,
      ]),
    ).toBe(true);
  });
});

describe("complemento y códigos", () => {
  const o = { codigo: "81.05", descripcion: "Fusión dorsal y dorsolumbar, técnica posterior" };

  // Solo el ingreso de Piso precarga todavía (BuscadorProcedimiento por omisión); Quirófano ya no:
  // ahí el complemento empieza vacío y lo tecleado se ofrece (cie.test.ts, «código y complemento»).
  it("Piso: se precarga con lo que escribió el médico; si tecleó un código, con la descripción", () => {
    expect(complementoTrasElegir(o, "", "instrumentación transpedicular de T9 a T11")).toBe(
      "instrumentación transpedicular de T9 a T11",
    );
    // 1136: nunca la descripción oficial (no es complemento): por código, o tecleado igual, vacío.
    expect(complementoTrasElegir(o, "", "81.05")).toBe("");
    expect(complementoTrasElegir(o, "", o.descripcion.toUpperCase())).toBe("");
    expect(complementoTrasElegir(o, "lo que ya escribió", "otra cosa")).toBe("lo que ya escribió");
  });

  it("forma canónica del código", () => {
    expect(normalizarCodigoCie9("7932")).toBe("79.32");
    expect(normalizarCodigoCie9("80.6x")).toBe("80.6X");
    expect(normalizarCodigoCie9("00a1")).toBe("00.A1");
    expect(normalizarCodigoCie9("RAFI")).toBeNull();
  });
});

describe("varios procedimientos: lo demás para el Complemento", () => {
  const grupos = [
    { interpretacion: "Colecistectomía laparoscópica", codigos: ["51.23", "51.22"] },
    { interpretacion: "Plastia umbilical", codigos: ["53.49"] },
    { interpretacion: "Otras opciones", codigos: [] },
  ];

  it("al elegir el principal se ofrecen los otros procedimientos con su primer código", () => {
    expect(restoParaComplemento("51.22", grupos)).toBe("Plastia umbilical (53.49); Otras opciones");
    expect(restoParaComplemento("53.49", grupos.slice(0, 2))).toBe(
      "Colecistectomía laparoscópica (51.23)",
    );
    // Sin grupos, o si se eligió algo fuera de ellos, nada.
    expect(restoParaComplemento("51.23", undefined)).toBe("");
    expect(restoParaComplemento("54.11", grupos)).toBe("");
  });

  it("se añade al final del complemento, una vez y sin pasar del tope", () => {
    expect(complementoConResto("cole lap y plastia", "Plastia umbilical (53.49)", 300)).toBe(
      "cole lap y plastia; Plastia umbilical (53.49)",
    );
    expect(complementoConResto("", "Plastia umbilical (53.49)", 300)).toBe(
      "Plastia umbilical (53.49)",
    );
    expect(
      complementoConResto("x; Plastia umbilical (53.49)", "Plastia umbilical (53.49)", 300),
    ).toBe("x; Plastia umbilical (53.49)");
    expect(complementoConResto("abc", "defgh", 6)).toBe("abc; d");
  });
});

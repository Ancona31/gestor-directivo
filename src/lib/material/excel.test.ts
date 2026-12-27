import { describe, expect, it } from "vitest";
import {
  avisoDePocasClaves,
  avisoDeSaltados,
  acomodoGuardadoDe,
  acomodoParaGuardar,
  claveDeRenglon,
  columnaDeLetra,
  columnasDe,
  faltaParaLeer,
  impideSeguir,
  lecturaEn,
  lecturaGuardada,
  leerRenglones,
  letraDeColumna,
  precioDeCelda,
  proponerLectura,
  reconocerColumnas,
  rellenarCombinadas,
  renglonesParaEnviar,
  renglonesValidos,
  senalar,
  type Celda,
  type HojaLeida,
  type LibroLeido,
} from "./excel";

/**
 * Un libro con la forma difícil del Excel de un contrato (§4.2): hoja de presupuesto por hospital,
 * la tabla principal tras títulos combinados, encabezado de dos filas con la clave partida en tres
 * columnas, partida en una sola celda combinada, sistema combinado hacia abajo, fila de totales,
 * hoja de instrumental y una hoja oculta de resumen. Empresas y precios inventados.
 */
const DESC_DCP =
  "Placas rectas, con orificios de compresión dinámica para tornillos de 3.5 y 4.0 mm.";
const DESC_TORN =
  "Tornillos para hueso cortical, de 3.5 mm de diámetro. Longitud: de 10.0 mm a 110.0 mm.";

function anexo(): HojaLeida {
  const filas: Celda[][] = [
    ["ANEXO ECONÓMICO · LICITACIÓN DE PRUEBA LP-0000", null, null, null, null],
    ["Proveedor: (se elige en la app)", null],
    [],
    ["Fecha de prueba", null, null, null, null, null, null, null, null, null, 2026],
    [],
    [],
    [
      "PARTIDA",
      "RENGLÓN",
      "REGIÓN ANATÓMICA",
      "SISTEMA",
      "CLAVE",
      null,
      null,
      "DESCRIPCIÓN",
      "UNIDAD",
      "CANTIDAD",
      "PRECIO UNITARIO",
      "MONTO",
      "MONTO CON IVA",
    ],
    [null, null, null, null, "GRUPO", "GENÉRICO", "ESPECÍFICO"],
    [
      "ÚNICA",
      1,
      "Antebrazo",
      "SISTEMA DE PLACAS 3.5",
      60,
      725,
      1642,
      DESC_DCP,
      "PIEZA",
      1,
      1100,
      1100,
      1276,
    ],
    [null, 2, null, null, "060", "899", "0305", DESC_TORN, "PIEZA", 1, "$ 45.50", 45.5, 52.78],
    ["MIEMBRO PÉLVICO", "MIEMBRO PÉLVICO", "MIEMBRO PÉLVICO", "MIEMBRO PÉLVICO"],
    [
      null,
      3,
      "Cadera",
      "SISTEMA DHS",
      60,
      725,
      5338,
      "Placa para tornillo dinámico de cadera.",
      "PIEZA",
      1,
      4100.4,
      4100.4,
      4756.46,
    ],
    [
      null,
      4,
      null,
      null,
      60,
      725,
      "53a8",
      "Clave con letra (error de dedo)",
      "PIEZA",
      1,
      10,
      10,
      11.6,
    ],
    [null, 5, null, null, null, null, null, "Renglón sin clave ni precio", "PIEZA"],
    [
      "TOTAL",
      "TOTAL",
      "TOTAL",
      "TOTAL",
      "TOTAL",
      "TOTAL",
      "TOTAL",
      "TOTAL",
      null,
      null,
      null,
      5255.9,
      6096.84,
    ],
    ["Firma del proveedor"],
  ];
  return {
    nombre: "Anexo económico",
    oculta: false,
    filas,
    combinadas: [
      { r0: 0, c0: 0, r1: 0, c1: 12 },
      { r0: 6, c0: 0, r1: 7, c1: 0 },
      { r0: 6, c0: 1, r1: 7, c1: 1 },
      { r0: 6, c0: 2, r1: 7, c1: 2 },
      { r0: 6, c0: 3, r1: 7, c1: 3 },
      { r0: 6, c0: 4, r1: 6, c1: 6 },
      { r0: 6, c0: 7, r1: 7, c1: 7 },
      { r0: 6, c0: 10, r1: 7, c1: 10 },
      // Partida única y el sistema 3.5 y su región, combinados hacia abajo.
      { r0: 8, c0: 0, r1: 13, c1: 0 },
      { r0: 8, c0: 3, r1: 9, c1: 3 },
      { r0: 8, c0: 2, r1: 9, c1: 2 },
      { r0: 10, c0: 0, r1: 10, c1: 12 },
      { r0: 11, c0: 3, r1: 13, c1: 3 },
    ],
  };
}

const libro = (): LibroLeido => ({
  hojas: [
    {
      nombre: "Presupuesto por hospital",
      oculta: false,
      filas: [
        ["HOSPITAL", "PROCEDIMIENTOS", "PRESUPUESTO SIN IVA", "PRESUPUESTO CON IVA"],
        ["Hospital de prueba", 120, 900000, 1044000],
      ],
      combinadas: [],
    },
    anexo(),
    {
      nombre: "Sets e instrumental",
      oculta: false,
      filas: [
        ["SISTEMA", "INSTRUMENTAL QUE SE PRESTA"],
        ["DHS", "Caja de instrumental completa"],
      ],
      combinadas: [],
    },
    {
      nombre: "Resumen",
      oculta: true,
      filas: [
        ["CLAVE", "DESCRIPCIÓN", "PRECIO UNITARIO", "SISTEMA", "REGIÓN"],
        ["060.725.1642", "Resumen", 1, "X", "Y"],
      ],
      combinadas: [],
    },
  ],
});

describe("columnas", () => {
  it("letras de Excel ida y vuelta", () => {
    expect([0, 25, 26, 27, 701].map(letraDeColumna)).toEqual(["A", "Z", "AA", "AB", "ZZ"]);
    expect(columnaDeLetra("AB")).toBe(27);
    expect(columnaDeLetra("a")).toBeNull();
  });

  it("reconoce la clave en tres columnas y no confunde el precio con el monto con IVA", () => {
    const a = reconocerColumnas([
      "Partida",
      "Región anatómica",
      "Sistema",
      "Clave grupo",
      "Clave genérico",
      "Clave específico",
      "Descripción",
      "Monto con IVA",
      "Precio unitario con IVA",
      "Precio unitario",
      "Cantidad máxima",
      "Marca",
    ]);
    expect(a.clave).toEqual({ tipo: "tres", cols: [3, 4, 5] });
    expect(a.descripcion).toBe(6);
    expect(a.grupo).toBe(2);
    expect(a.region).toBe(1);
    expect(a.precio).toBe(9);
    expect(a.cantidadMaxima).toBe(10);
    expect(a.marca).toBe(11);
  });

  it("clave en una sola columna; sin descripción no se puede cotejar", () => {
    const a = reconocerColumnas(["No.", "Clave CB", "Grupo", "Precio"]);
    expect(a.clave).toEqual({ tipo: "una", col: 1 });
    expect(a.grupo).toBe(2);
    const falta = (cambio: Partial<typeof a>, dudas = {}) =>
      faltaParaLeer({ acomodo: { ...a, ...cambio }, dudas });
    expect(falta({})).toBe("de la descripción");
    expect(falta({ clave: null })).toBe("de la clave y la de la descripción");
    expect(falta({ clave: null, descripcion: 2 })).toBe("de la clave");
    // Que no haya precio no impide seguir; que haya duda, sí.
    expect(falta({ descripcion: 2, precio: null })).toBeNull();
    expect(falta({ descripcion: 2, precio: null }, { precio: [3, 4] })).toBe("del precio");
  });
});

describe("la clave de un renglón", () => {
  it("repone los ceros que se perdieron", () => {
    const tres = { tipo: "tres" as const, cols: [0, 1, 2] as [number, number, number] };
    expect(claveDeRenglon([60, 725, 1642], tres)).toEqual({
      clave: "060.725.1642",
      claveExcel: "60 · 725 · 1642",
    });
    expect(claveDeRenglon([60, 899, 305], tres).clave).toBe("060.899.0305");
    expect(claveDeRenglon([60, 725, "53a8"], tres)).toEqual({
      clave: null,
      claveExcel: "60 · 725 · 53a8",
    });
    expect(claveDeRenglon([60, 72555, 1], tres).clave).toBeNull();
  });
  it("en una columna, con o sin puntos", () => {
    const una = { tipo: "una" as const, col: 0 };
    expect(claveDeRenglon(["060.725.1642"], una).clave).toBe("060.725.1642");
    expect(claveDeRenglon(["0607251642"], una).clave).toBe("060.725.1642");
    expect(claveDeRenglon([607251642], una).clave).toBe("060.725.1642");
    expect(claveDeRenglon(["60-725-1642"], una).clave).toBe("060.725.1642");
    expect(claveDeRenglon(["060 725 1642"], una).clave).toBe("060.725.1642");
    expect(claveDeRenglon(["N/A"], una)).toEqual({ clave: null, claveExcel: "N/A" });
  });
});

describe("precio", () => {
  it("número o texto con signo y comas", () => {
    expect(precioDeCelda(1100)).toBe(1100);
    expect(precioDeCelda("$ 1,234.50")).toBe(1234.5);
    expect(precioDeCelda("1234,5")).toBe(1234.5);
    expect(precioDeCelda(4100.456)).toBe(4100.46);
    expect(precioDeCelda("No lo requiere")).toBeNull();
    expect(precioDeCelda(-3)).toBeNull();
    expect(precioDeCelda(null)).toBeNull();
  });
});

describe("leer el Excel del contrato", () => {
  it("las celdas combinadas se llenan con su valor", () => {
    const f = rellenarCombinadas(anexo());
    expect(f[6][5]).toBe("CLAVE");
    expect(f[9][0]).toBe("ÚNICA");
    expect(f[9][3]).toBe("SISTEMA DE PLACAS 3.5");
  });

  it("escoge la tabla principal, aunque haya otras hojas y una oculta", () => {
    const l = proponerLectura(libro());
    expect(l).not.toBeNull();
    expect(l!.hoja).toBe(1);
    expect(l!.encabezado).toBe(6);
    expect(l!.datos).toBe(8);
    expect(l!.acomodo.clave).toEqual({ tipo: "tres", cols: [4, 5, 6] });
    expect(l!.acomodo.descripcion).toBe(7);
    expect(l!.acomodo.grupo).toBe(3);
    expect(l!.acomodo.region).toBe(2);
    expect(l!.acomodo.precio).toBe(10);
  });

  it("arma los renglones, salta títulos y aparta los totales", () => {
    const lb = libro();
    const r = leerRenglones(lb, proponerLectura(lb)!);
    expect(r.renglones.map((x) => [x.fila, x.clave, x.grupo, x.region, x.precio])).toEqual([
      [9, "060.725.1642", "SISTEMA DE PLACAS 3.5", "Antebrazo", 1100],
      [10, "060.899.0305", "SISTEMA DE PLACAS 3.5", "Antebrazo", 45.5],
      [12, "060.725.5338", "SISTEMA DHS", "Cadera", 4100.4],
      [13, null, "SISTEMA DHS", "Cadera", 10],
    ]);
    expect(r.renglones[3].claveExcel).toBe("60 · 725 · 53a8");
    expect(r.renglones[0].descripcion).toBe(DESC_DCP);
    expect(r.filaTotales).toBe(15);
    expect(r.apartados).toEqual([11, 14, 15, 16]);
    expect(r.clavesTrasTotales).toBe(0);
    expect(r.grupos).toBe(2);
  });

  it("si la hoja oculta es la única con tabla, la usa", () => {
    const lb = libro();
    lb.hojas = [lb.hojas[0], lb.hojas[3]];
    expect(proponerLectura(lb)?.hoja).toBe(1);
  });

  it("ninguna hoja parece la tabla: null (la jefatura señala las columnas)", () => {
    expect(proponerLectura({ hojas: [libro().hojas[0], libro().hojas[2]] })).toBeNull();
  });

  it("la jefatura cambia la fila de encabezados y las columnas se reconocen de nuevo", () => {
    const lb = libro();
    const l = lecturaEn(lb, 1, 6);
    expect(l.acomodo.clave).toEqual({ tipo: "tres", cols: [4, 5, 6] });
    const cols = columnasDe(lb, l);
    expect(cols[4].texto).toBe("CLAVE GRUPO");
    expect(cols[12].texto).toBe("MONTO CON IVA");
  });

  it("sin grupo en el Excel, los renglones van al título de arriba o a un grupo único", () => {
    const lb = libro();
    const l = proponerLectura(lb)!;
    const r = leerRenglones(lb, { ...l, acomodo: { ...l.acomodo, grupo: null, region: null } });
    expect(r.renglones.map((x) => x.grupo)).toEqual([
      "Grupo único",
      "Grupo único",
      "MIEMBRO PÉLVICO",
      "MIEMBRO PÉLVICO",
    ]);
  });
});

describe("el acomodo se recuerda por proveedor", () => {
  it("ida y vuelta con letras", () => {
    const lb = libro();
    const l = proponerLectura(lb)!;
    const g = acomodoParaGuardar(lb, l);
    expect(g).toMatchObject({
      hoja: "Anexo económico",
      fila: 7,
      clave: ["E", "F", "G"],
      descripcion: "H",
      grupo: "D",
      precio: "K",
    });
    const de = acomodoGuardadoDe(JSON.parse(JSON.stringify(g)));
    expect(de).toEqual(g);
    expect(lecturaGuardada(lb, de!)).toEqual(l);
  });
  it("no aplica si el libro es otro", () => {
    const g = acomodoParaGuardar(libro(), proponerLectura(libro())!);
    expect(lecturaGuardada({ hojas: [libro().hojas[0]] }, g)).toBeNull();
    expect(acomodoGuardadoDe({ hoja: 3 })).toBeNull();
    expect(acomodoGuardadoDe(null)).toBeNull();
  });
});

describe("lo que viaja a la base", () => {
  it("solo los renglones, con los nombres de la base", () => {
    const lb = libro();
    const [p] = renglonesParaEnviar(leerRenglones(lb, proponerLectura(lb)!).renglones);
    expect(p).toEqual({
      fila: 9,
      clave_excel: "60 · 725 · 1642",
      clave: "060.725.1642",
      descripcion: DESC_DCP,
      grupo: "SISTEMA DE PLACAS 3.5",
      region: "Antebrazo",
      precio: 1100,
      cantidad_maxima: null,
      marca: null,
      fabricante: null,
      registro_sanitario: null,
    });
  });
});

/**
 * Un libro con encabezados abreviados y títulos combinados a lo ancho encima; las claves, a veces como número. Todo
 * inventado.
 */
const ABREVIADOS = [
  "Partida",
  "Renglón",
  "REGION ANATOMICA",
  "SISTEMA",
  "GPO",
  "GEN ",
  "ESP",
  "DESC CB",
  "UNI",
  "CANT",
  "PRECIO UNITARIO",
  "MONTO",
  "MONTO CON IVA",
];
function abreviado(titulos: Celda[][], nombre = "Tabla", encabezados = ABREVIADOS): HojaLeida {
  const dato = (n: number, sistema: string, ge: Celda, es: Celda): Celda[] => [
    n === 1 ? "UNICA" : null,
    n,
    "REGIÓN DE PRUEBA",
    sistema,
    "060",
    ge,
    es,
    `PIEZA DE PRUEBA ${n}`,
    "PZA",
    1,
    100 + n,
    100 + n,
    120 + n,
  ];
  const filas = [
    ...titulos,
    encabezados,
    dato(1, "PLACAS DE PRUEBA", "725", "1642"),
    dato(2, "PLACAS DE PRUEBA", 46, 315),
    dato(3, "CLAVOS DE PRUEBA", 46, "0315"),
    [null, null, null, null, null, null, null, null, null, 3, null, 306, 366],
  ];
  return {
    nombre,
    oculta: false,
    filas,
    combinadas: titulos
      .map((f, r) => ({ r0: r, c0: 0, r1: r, c1: 8, ancho: f.length === 1 }))
      .filter((m) => m.ancho)
      .map(({ r0, c0, r1, c1 }) => ({ r0, c0, r1, c1 })),
  };
}
const TITULO: Celda[] = ["ANEXO DE SISTEMAS CON SU CLAVE, DESCRIPCIÓN Y PRECIO"];
const deHojas = (...hojas: HojaLeida[]): LibroLeido => ({ hojas });
const resumenDe = (l: ReturnType<typeof proponerLectura>) =>
  l && { hoja: l.hoja, encabezado: l.encabezado, datos: l.datos, clave: l.acomodo.clave };

describe("encabezados abreviados y títulos encima", () => {
  it("GPO · GEN · ESP y DESC CB se reconocen; la clave repone sus ceros", () => {
    const lb = deHojas(abreviado([["DEPENDENCIA DE PRUEBA"], [], TITULO]));
    const l = proponerLectura(lb)!;
    expect(resumenDe(l)).toEqual({
      hoja: 0,
      encabezado: 3,
      datos: 4,
      clave: { tipo: "tres", cols: [4, 5, 6] },
    });
    expect(l.acomodo).toMatchObject({ descripcion: 7, grupo: 3, region: 2, precio: 10 });
    const r = leerRenglones(lb, l);
    expect(r.renglones.map((x) => [x.fila, x.clave, x.grupo, x.precio])).toEqual([
      [5, "060.725.1642", "PLACAS DE PRUEBA", 101],
      [6, "060.046.0315", "PLACAS DE PRUEBA", 102],
      [7, "060.046.0315", "CLAVOS DE PRUEBA", 103],
    ]);
    expect(r.grupos).toBe(2);
  });

  it.each<[string, Celda[]]>([
    ["combinado a lo ancho", TITULO],
    ["en una sola celda", ["CONTRATO DE SISTEMAS", null]],
    [
      "combinado y con la fecha al lado",
      [...Array<Celda>(9).fill("SISTEMAS CONTRATADOS"), null, "Enero 2026"],
    ],
  ])("un título %s no se mezcla con los encabezados", (_, titulo) => {
    const lb = deHojas(abreviado([titulo]));
    expect(proponerLectura(lb)!.encabezado).toBe(1);
    // Aunque la jefatura elija esa fila a mano.
    expect(leerRenglones(lb, lecturaEn(lb, 0, 0)).grupos).toBe(2);
    expect(lecturaEn(lb, 0, 0).datos).toBe(2);
  });

  it("encuentra los encabezados hasta la fila 60, antes que una hoja oculta", () => {
    const titulos = Array.from({ length: 59 }, (_, i): Celda[] => [`Nota ${i}`, `Texto ${i}`]);
    const oculta = { ...abreviado([]), nombre: "Copia", oculta: true };
    expect(resumenDe(proponerLectura(deHojas(oculta, abreviado(titulos))))).toMatchObject({
      hoja: 1,
      encabezado: 59,
    });
    expect(proponerLectura(deHojas(abreviado([...titulos, ["Una más", "Otra"]])))).toBeNull();
  });

  it("CLAVES en una columna, DESC y GPO; «% DESC» no es la descripción", () => {
    const a = reconocerColumnas(["GPO", "CLAVES", "% DESC", "DESC", "PRECIO UNITARIO"]);
    expect(a).toMatchObject({
      clave: { tipo: "una", col: 1 },
      descripcion: 3,
      grupo: 0,
      precio: 4,
    });
  });

  it("GEN y ESP sueltos no son la clave", () => {
    expect(reconocerColumnas(["GEN", "NOMBRE", "ESP"]).clave).toBeNull();
    expect(reconocerColumnas(["CLAVE", "GEN", "NOMBRE", "ESP"]).clave).toEqual({
      tipo: "una",
      col: 0,
    });
  });
});

describe("lo que ya se leía se sigue leyendo", () => {
  const fila: Celda[] = ["060.725.1642", "Placa de prueba", "Sistema de prueba", 100];
  it.each([5, 15, 30, 39])("con %i filas de título", (n) => {
    const titulos = Array.from({ length: n }, (_, i): Celda[] => [`Título ${i}`]);
    const filas: Celda[][] = [
      ...titulos,
      ["Clave SAI", "Descripción del bien", "Grupo", "P.U. sin IVA"],
      fila,
    ];
    const l = proponerLectura(deHojas({ nombre: "A", oculta: false, filas, combinadas: [] }));
    expect(l).toMatchObject({
      encabezado: n,
      acomodo: { clave: { tipo: "una", col: 0 }, descripcion: 1, grupo: 2, precio: 3 },
    });
  });

  it("«CLAVE» y «PRECIO» sobre sus partes siguen sirviendo", () => {
    const base = { nombre: "A", oculta: false };
    const sub: Celda[] = [null, "GENÉRICO", "ESPECÍFICO", "DESCRIPCIÓN", "PRECIO UNITARIO"];
    const datos: Celda[] = [60, 725, 1642, "Placa de prueba", 100];
    const a = deHojas({
      ...base,
      filas: [["CLAVE"], sub, datos],
      combinadas: [{ r0: 0, c0: 0, r1: 0, c1: 2 }],
    });
    expect(leerRenglones(a, proponerLectura(a)!).renglones[0].clave).toBe("060.725.1642");
    const b = deHojas({
      ...base,
      filas: [
        [null, null, null, null, "PRECIO"],
        ["GRUPO", "GENÉRICO", "ESPECÍFICO", "DESCRIPCIÓN", "UNITARIO"],
        datos,
      ],
      combinadas: [],
    });
    expect(leerRenglones(b, proponerLectura(b)!).renglones[0].precio).toBe(100);
  });
});

/** Con palabras que pueden ser otra cosa, deciden los renglones de abajo; si no alcanza, se pregunta. */
describe("los datos deciden qué columna es", () => {
  const CLAVES = ["060.725.1642", "060.899.0305", "060.046.0315", "060.725.5338"];
  const hoja = (nombre: string, encabezados: Celda[], fila: (i: number) => Celda[], n = 4) => ({
    nombre,
    oculta: false,
    filas: [encabezados, ...Array.from({ length: n }, (_, i) => fila(i))],
    combinadas: [],
  });
  const leer = (...hojas: HojaLeida[]) => {
    const lb = deHojas(...hojas);
    const l = proponerLectura(lb);
    return { l, lb, r: l && leerRenglones(lb, l), hoja: l && hojas[l.hoja].nombre };
  };
  const texto = (i: number) => `Pieza de prueba ${["uno", "dos", "tres", "cuatro"][i % 4]}`;

  it.each(["CLAVES", "CLAVE"])("un resumen con conteos en %s no le gana a la tabla", (titulo) => {
    const resumen = hoja("Resumen", ["SISTEMA", titulo, "DESCRIPCIÓN", "PRECIO"], (i) => [
      `Sistema ${i}`,
      12 + i,
      texto(i),
      1000,
    ]);
    const buena = hoja("Contrato", ["CLAVE", "DESCRIPCIÓN", "PRECIO UNITARIO"], (i) => [
      CLAVES[i],
      texto(i),
      100 + i,
    ]);
    for (const hojas of [
      [resumen, buena],
      [buena, resumen],
      [resumen, { ...buena, oculta: true }],
    ]) {
      const x = leer(...hojas);
      expect(x.hoja).toBe("Contrato");
      expect(x.r!.renglones.map((y) => y.clave)).toEqual(CLAVES);
      expect(impideSeguir(x.l!, x.r!)).toBeNull();
    }
    // Solo el resumen: no se puede seguir y dice qué falta.
    const lb = deHojas(resumen);
    const l = lecturaEn(lb, 0, 0);
    expect(impideSeguir(l, leerRenglones(lb, l))).toMatch(
      titulo === "CLAVES" ? /^Falta señalar la columna de la clave$/ : /^Ningún renglón sale/,
    );
  });

  it("pocas claves válidas: avisa y deja seguir", () => {
    const x = leer(
      hoja(
        "A",
        ["CLAVE", "DESCRIPCIÓN", "PRECIO UNITARIO"],
        (i) => [i ? `X-${i}` : CLAVES[0], texto(i), 100],
        10,
      ),
    );
    expect(impideSeguir(x.l!, x.r!)).toBeNull();
    expect(avisoDePocasClaves(x.l!, x.r!)).toBe(
      "Solo 1 de 10 renglones sale con una clave válida: revisa que la columna sea la correcta",
    );
  });

  it("título y encabezados combinados a lo ancho", () => {
    const ancho = (a: Celda, b: Celda, c: Celda): Celda[] => {
      const f = Array<Celda>(13).fill(null);
      [f[0], f[4], f[9]] = [a, b, c];
      return f;
    };
    const filas = [
      ["CONTRATO DE PRUEBA"],
      ancho("CLAVE", "DESCRIPCIÓN", "PRECIO UNITARIO"),
      ...CLAVES.map((k, i) => ancho(k, texto(i), 100 + i)),
    ];
    const combinadas = [
      { r0: 0, c0: 0, r1: 0, c1: 12 },
      ...filas.slice(1).flatMap((_, i) =>
        [
          [0, 3],
          [4, 8],
          [9, 12],
        ].map(([c0, c1]) => ({ r0: i + 1, c0, r1: i + 1, c1 })),
      ),
    ];
    const x = leer({ nombre: "A", oculta: false, filas, combinadas });
    expect(x.l).toMatchObject({ encabezado: 1, acomodo: { descripcion: 4, precio: 9 } });
    expect(x.l!.dudas).toBeUndefined();
    expect(x.r!.renglones.map((y) => [y.clave, y.precio])).toEqual(
      CLAVES.map((k, i) => [k, 100 + i]),
    );
  });

  it.each<[string, (i: number) => Celda]>([
    ["en número", (i) => 5 + i],
    ["en porcentaje", (i) => `${5 + i}%`],
    ["escrito", (i) => `Descuento de ${i}`],
  ])("DESC. con un descuento %s no es la descripción", (_, descuento) => {
    const x = leer(
      hoja("A", ["CLAVE", "CONCEPTO", "PRECIO UNITARIO", "DESC."], (i) => [
        CLAVES[i],
        texto(i),
        100,
        descuento(i),
      ]),
    );
    expect(x.l!.acomodo).toMatchObject({ clave: { col: 0 }, descripcion: null, precio: 2 });
    expect(impideSeguir(x.l!, x.r!)).toBe("Falta señalar la columna de la descripción");
  });

  it("NÚM. DE CLAVES no es la clave; CÓDIGO sí, si abajo hay claves", () => {
    const enc = ["SUBPARTIDA", "NÚM. DE CLAVES", "CÓDIGO", "DESCRIPCIÓN", "PRECIO UNITARIO"];
    const con = (codigo: (i: number) => Celda) =>
      leer(hoja("A", enc, (i) => [`Lote ${i}`, 4, codigo(i), texto(i), 100])).l;
    expect(con((i) => CLAVES[i])!.acomodo.clave).toEqual({ tipo: "una", col: 2 });
    expect(con((i) => `AB-${i}`)).toBeNull();
  });

  describe("precio", () => {
    const con = (encabezados: string[], datos: (i: number) => Celda[], clave = "CLAVES") => {
      const x = leer(
        hoja("A", [clave, "DESCRIPCIÓN", ...encabezados], (i) => [
          CLAVES[i],
          texto(i),
          ...datos(i),
        ]),
      );
      return [x.l!.acomodo.precio, x.l!.dudas?.precio];
    };
    const dos = (i: number) => [100 + i, 900 + i];

    it.each(["P. UNIT.", "P.U.", "PRECIO POR PIEZA", "COSTO UNITARIO", "UNITARIO"])(
      "%s le gana al máximo, al mínimo y al total",
      (unitario) => {
        for (const clave of ["CLAVE", "CLAVES"])
          for (const otro of ["PRECIO MÁXIMO", "PRECIO MÍNIMO", "PRECIO TOTAL", "PRECIO CON IVA"]) {
            expect(con([unitario, otro], dos, clave)).toEqual([2, undefined]);
            expect(con([otro, unitario], dos, clave)).toEqual([3, undefined]);
          }
      },
    );
    it("sin uno que diga «unitario», se pregunta", () => {
      expect(con(["PRECIO MÁXIMO"], (i) => [i + 1])).toEqual([null, [2]]);
      expect(con(["PRECIO MÍNIMO", "PRECIO MÁXIMO"], dos)).toEqual([null, [2, 3]]);
      expect(con(["PRECIO", "PRECIO MÁXIMO"], dos)).toEqual([null, [2, 3]]);
      expect(con(["PRECIO UNITARIO 2025", "PRECIO UNITARIO 2026"], dos)).toEqual([null, [2, 3]]);
    });
    it("uno solo, o dos que traen lo mismo, no se preguntan", () => {
      expect(con(["PRECIO", "IMPORTE"], dos)).toEqual([2, undefined]);
      expect(con(["PRECIO UNITARIO", "P.U."], (i) => [100 + i, 100 + i])).toEqual([2, undefined]);
      expect(con(["PRECIO UNITARIO", "PRECIO UNITARIO SIN IVA"], dos)).toEqual([3, undefined]);
    });
    it("sin columna de precio se sigue como siempre", () => {
      const x = leer(hoja("A", ["CLAVE", "DESCRIPCIÓN"], (i) => [CLAVES[i], texto(i)]));
      expect(x.l!.acomodo.precio).toBeNull();
      expect(impideSeguir(x.l!, x.r!)).toBeNull();
    });
    it("PRECIO combinado sobre UNITARIO y TOTAL", () => {
      const filas: Celda[][] = [
        ["CLAVE", "DESCRIPCIÓN", "PRECIO", null],
        [null, null, "TOTAL", "UNITARIO"],
        ...CLAVES.map((k, i): Celda[] => [k, texto(i), 900 + i, 100 + i]),
      ];
      const combinadas = [{ r0: 0, c0: 2, r1: 0, c1: 3 }];
      const x = leer({ nombre: "A", oculta: false, filas, combinadas });
      expect(x.l!.acomodo.precio).toBe(3);
      expect(x.r!.renglones).toHaveLength(4);
    });
  });

  it("dos claves, descripciones o cantidades máximas distintas: se pregunta, y señalar o «No viene» lo resuelve", () => {
    const enc = ["CLAVE", "CLAVE DEL HOSPITAL", "DESCRIPCIÓN", "DESCRIPCIÓN DEL BIEN"];
    const x = leer(
      hoja("A", [...enc, "PRECIO UNITARIO", "CANTIDAD MÁXIMA", "CANTIDAD MÁXIMA ANUAL"], (i) => [
        CLAVES[i],
        CLAVES[(i + 1) % 4],
        texto(i),
        `Otra ${texto(i)}`,
        100,
        5 + i,
        50 + i,
      ]),
    );
    expect(x.l!.dudas).toEqual({ clave: [0, 1], descripcion: [2, 3], cantidadMaxima: [5, 6] });
    expect(impideSeguir(x.l!, x.r!)).toBe(
      "Falta señalar la columna de la clave, la de la descripción y la de la cantidad máxima",
    );
    const l = senalar(x.l!, {
      clave: { tipo: "una", col: 1 },
      descripcion: 3,
      cantidadMaxima: null,
    });
    expect(l.dudas).toBeUndefined();
    expect(impideSeguir(l, leerRenglones(x.lb, l))).toBeNull();
  });

  it("GPO · GEN · ESP con conteos no es la clave", () => {
    const x = leer(
      hoja("A", ["GPO", "GEN", "ESP", "DESC", "P. UNIT."], (i) => [i, 1, 2, texto(i), 100]),
    );
    expect(x.l).toBeNull();
  });
});

describe("lo señalado se reconoce por sus encabezados", () => {
  const RAROS = ABREVIADOS.map((t) => (t === "DESC CB" ? "Concepto" : t));
  /** La jefatura señaló «Concepto» como descripción y se guardó. */
  const guardado = (encabezados = RAROS) => {
    const lb = deHojas(abreviado([TITULO], "Hoja del 2026", encabezados));
    const l = lecturaEn(lb, 0, 1);
    expect(l.acomodo.descripcion).toBeNull();
    return acomodoGuardadoDe(
      JSON.parse(
        JSON.stringify(acomodoParaGuardar(lb, { ...l, acomodo: { ...l.acomodo, descripcion: 7 } })),
      ),
    )!;
  };
  const RESUMEN: HojaLeida = {
    nombre: "Resumen",
    oculta: false,
    filas: [["UNIDAD", "PRESUPUESTO"]],
    combinadas: [],
  };

  it("aunque la hoja cambie de nombre y la fila se mueva", () => {
    const otro = deHojas(RESUMEN, abreviado([TITULO, [], TITULO, TITULO], "Anexo nuevo", RAROS));
    expect(lecturaGuardada(otro, guardado())).toMatchObject({
      hoja: 1,
      encabezado: 4,
      datos: 5,
      acomodo: { descripcion: 7, clave: { tipo: "tres", cols: [4, 5, 6] } },
    });
  });

  it("el año en un encabezado no lo cambia; si hay dos hojas iguales, la que se ve", () => {
    const con = (anio: number) => RAROS.map((t) => (t === "MONTO" ? `MONTO ${anio}` : t));
    const precio = (anio: number) =>
      con(anio).map((t) => (t === "PRECIO UNITARIO" ? `Precio unitario ${anio}` : t));
    const otro = deHojas(
      { ...abreviado([], "Copia", precio(2027)), oculta: true },
      abreviado([], "Buena", precio(2027)),
    );
    expect(lecturaGuardada(otro, guardado(precio(2026)))?.hoja).toBe(1);
  });

  it("con las columnas en otro orden no se aplica, ni en la misma hoja y fila", () => {
    const otras = [...RAROS];
    [otras[7], otras[8]] = [otras[8], "DESCRIPCIÓN"];
    const otro = deHojas(abreviado([TITULO], "Hoja del 2026", otras));
    expect(lecturaGuardada(otro, guardado())).toBeNull();
  });

  it("lo guardado sin encabezados no se puede comprobar: no se usa", () => {
    const viejo = { ...guardado(), encabezados: undefined };
    const igual = deHojas(abreviado([TITULO], "Hoja del 2026", RAROS));
    expect(lecturaGuardada(igual, viejo)).toBeNull();
  });

  describe("si cambió un encabezado señalado, esa columna no se adivina", () => {
    const hoja = (...encabezados: string[]) =>
      deHojas({
        nombre: "Hoja 1",
        oculta: false,
        filas: [
          encabezados,
          ["060.725.1642", "Placa de prueba", 100],
          ["060.899.0305", "Tornillo de prueba", 200],
        ],
        combinadas: [],
      });
    const antes = hoja("Artículo", "Concepto", "Importe");
    const senalado = senalar(lecturaEn(antes, 0, 0), {
      clave: { tipo: "una", col: 0 },
      descripcion: 1,
      precio: 2,
    });
    const g = acomodoGuardadoDe(JSON.parse(JSON.stringify(acomodoParaGuardar(antes, senalado))))!;

    it("igual que la vez pasada: se usa completo", () => {
      expect(lecturaGuardada(antes, g)).toEqual(senalado);
    });
    it("«Importe» pasa a «Cantidad»: el precio queda sin reconocer", () => {
      const l = lecturaGuardada(hoja("Artículo", "Concepto", "Cantidad"), g)!;
      expect(l.acomodo).toMatchObject({ clave: { col: 0 }, descripcion: 1, precio: null });
      expect(faltaParaLeer(l)).toBe("del precio");
      expect(faltaParaLeer(senalar(l, { precio: null }))).toBeNull();
    });
    it("«Artículo» pasa a «Modelo»: la clave queda sin reconocer", () => {
      const l = lecturaGuardada(hoja("Modelo", "Concepto", "Importe"), g)!;
      expect(l.acomodo).toMatchObject({ clave: null, descripcion: 1, precio: 2 });
      expect(faltaParaLeer(l)).toBe("de la clave");
    });
    it("si se borró el encabezado, tampoco se usa", () => {
      expect(lecturaGuardada(hoja("Artículo", "Concepto", ""), g)!.acomodo.precio).toBeNull();
    });
  });

  it("cabe en lo que acepta la base (4,000 letras)", () => {
    const muchos = Array.from({ length: 90 }, (_, i) => `${i} ${"encabezado largo ".repeat(6)}`);
    const lb = deHojas(abreviado([], "H".repeat(120), [...RAROS, ...muchos]));
    const g = acomodoParaGuardar(lb, lecturaEn(lb, 0, 0));
    expect(JSON.stringify(g).length + g.encabezados!.length + 30).toBeLessThan(4000);
    expect(acomodoGuardadoDe(g)?.encabezados).toEqual(g.encabezados);
  });
});

describe("lo que se salta y las claves con terminación (113)", () => {
  const de = (filas: Celda[][]) => {
    const lb = { hojas: [{ nombre: "Tabla", oculta: false, filas, combinadas: [] }] };
    return leerRenglones(lb, lecturaEn(lb, 0, 0));
  };
  const E: Celda[] = ["CLAVE", "DESCRIPCIÓN", "PRECIO UNITARIO"];
  const p = (clave: Celda): Celda[] => [clave, "Pieza de prueba", 100];

  it("dice cuántos se saltó y en qué filas; los vacíos no cuentan", () => {
    const r = de([
      E,
      ["MIEMBRO TORÁCICO", null, null],
      p("060.725.1642"),
      [null, null, null],
      [null, "Nota de prueba", null],
      p("060.725.1643"),
    ]);
    expect(r.renglones).toHaveLength(2);
    expect(r.apartados).toEqual([2, 5]);
    expect(avisoDeSaltados(r)).toBe(
      "Se saltaron 2 renglones sin clave (títulos, notas o totales): filas 2 y 5.",
    );
    expect(avisoDeSaltados(de([E, p("060.725.1642")]))).toBeNull();
    expect(avisoDeSaltados({ ...r, apartados: [2] })).toContain("Se saltó 1 renglón sin clave");
    expect(avisoDeSaltados({ ...r, apartados: [2, 3, 4, 5, 6, 7, 8] })).toContain(
      "filas 2, 3, 4, 5, 6 y 2 más.",
    );
  });

  it("las claves que siguen a los totales no se pierden en silencio", () => {
    const r = de([
      E,
      p("060.725.1642"),
      ["TOTAL", null, 100],
      p("060.725.1643"),
      ["Firma", null, null],
    ]);
    expect(r.renglones).toHaveLength(1);
    expect(r).toMatchObject({ filaTotales: 3, clavesTrasTotales: 1, apartados: [3, 4, 5] });
    expect(avisoDeSaltados(r)).toBe("Se saltaron 3 renglones: filas 3, 4 y 5.");
  });

  it.each([
    ["060.725.5338.00.01", "060.725.5338"],
    ["060-725-5338-00-01", "060.725.5338"],
    ["060 725 5338 01", "060.725.5338"],
    ["60.725.533.00.01", "060.725.0533"],
  ])("%s: se toma la del catálogo y se conserva completa", (venia, clave) => {
    const [r] = de([E, p(venia)]).renglones;
    expect(r).toMatchObject({ clave, claveExcel: venia });
    expect(renglonesValidos(renglonesParaEnviar([r]))).toMatchObject([
      { clave, clave_excel: venia },
    ]);
  });

  it.each(["060.725.5338.0.1", "060.725.5338.00.01.02", "060.725.5338.001", "06072553380001"])(
    "%s no es una terminación: queda sin clave",
    (venia) =>
      expect(de([E, p(venia)]).renglones[0]).toMatchObject({ clave: null, claveExcel: venia }),
  );
});

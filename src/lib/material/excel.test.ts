import { describe, expect, it } from "vitest";
import {
  acomodoGuardadoDe,
  acomodoParaGuardar,
  claveDeRenglon,
  columnaDeLetra,
  columnasDe,
  faltaParaLeer,
  lecturaEn,
  lecturaGuardada,
  leerRenglones,
  letraDeColumna,
  precioDeCelda,
  proponerLectura,
  reconocerColumnas,
  rellenarCombinadas,
  renglonesParaEnviar,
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
    expect(faltaParaLeer(a)).toBe("la descripción");
    expect(faltaParaLeer({ ...a, clave: null })).toBe("la clave");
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
    expect(r.apartados).toBe(2);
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

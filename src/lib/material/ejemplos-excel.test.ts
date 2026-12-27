import { describe, expect, it } from "vitest";
import { ejemplosDeLectura } from "./ejemplos-excel";
import { lecturaEn, leerRenglones, senalar, type Celda, type Lectura } from "./excel";

/** Todo inventado. */
const libroDe = (filas: Celda[][]) => ({
  hojas: [{ nombre: "Tabla", oculta: false, filas, combinadas: [] }],
});
const ejemplos = (filas: Celda[][], cambio?: Parameters<typeof senalar>[1]) => {
  const libro = libroDe(filas);
  const l: Lectura = cambio ? senalar(lecturaEn(libro, 0, 0), cambio) : lecturaEn(libro, 0, 0);
  return ejemplosDeLectura(libro, l, leerRenglones(libro, l));
};
const TRES: Celda[] = ["SISTEMA", "GPO", "GEN", "ESP", "DESC", "PRECIO UNITARIO"];
const fila = (sistema: string, ge: Celda, e: Celda, g: Celda = "060"): Celda[] => [
  sistema,
  g,
  ge,
  e,
  `Pieza de prueba ${ge}-${e}`,
  100,
];

describe("ejemplos para comprobar cómo se leyó el Excel", () => {
  it("uno con ceros agregados y los demás de otros grupos, en el orden del archivo", () => {
    const x = ejemplos([
      TRES,
      fila("Uno", "725", "1642"),
      fila("Uno", "725", "1643"),
      fila("Dos", "899", "1305"),
      fila("Dos", 46, 315, 60),
      fila("Tres", "725", "5338"),
    ]);
    expect(x.map((e) => [e.renglon.fila, e.ceros])).toEqual([
      [2, 0],
      [5, 3],
      [6, 0],
    ]);
    expect(x[1]).toMatchObject({
      hoja: "Tabla",
      renglon: { clave: "060.046.0315", grupo: "Dos", precio: 100 },
      celdas: [
        { encabezado: "GPO", valor: "60" },
        { encabezado: "GEN", valor: "46" },
        { encabezado: "ESP", valor: "315" },
      ],
    });
    expect(x[1].trozos!.map((t) => (t.agregado ? `[${t.texto}]` : t.texto)).join("")).toBe(
      "[0]60.[0]46.[0]315",
    );
  });

  it("si hay menos de tres, los que haya; con un solo grupo, los primeros", () => {
    expect(ejemplos([TRES, fila("Uno", "725", "1642")])).toHaveLength(1);
    const uno = Array.from({ length: 5 }, (_, i) => fila("Uno", "725", `164${i}`));
    expect(ejemplos([TRES, ...uno]).map((e) => e.renglon.fila)).toEqual([2, 3, 4]);
  });

  it.each<[Celda, number]>([
    [600460315, 1],
    ["60-46-315", 3],
    ["0600460315", 0],
    ["060.046.0315", 0],
  ])("la clave en una columna, %s: se agregaron %i ceros", (clave, ceros) => {
    const [e] = ejemplos([
      ["CLAVE", "DESCRIPCIÓN"],
      [clave, "Pieza de prueba"],
    ]);
    expect(e.renglon.clave).toBe("060.046.0315");
    expect(e.ceros).toBe(ceros);
    expect(e.trozos!.map((t) => t.texto).join("")).toBe("060.046.0315");
    expect(e.celdas).toEqual([{ encabezado: "CLAVE", valor: String(clave) }]);
  });

  it("con terminación: uno se enseña siempre, con la completa y lo que se quitó", () => {
    const x = ejemplos([
      ["CLAVE", "DESCRIPCIÓN"],
      ...["060.046.0315", "060.046.0316", "060.046.0317", "060.725.5338.00.01"].map((c) => [
        c,
        "Pieza de prueba",
      ]),
    ]);
    expect(x).toHaveLength(3);
    expect(x[2]).toMatchObject({
      terminacion: ".00.01",
      ceros: 0,
      renglon: { clave: "060.725.5338", claveExcel: "060.725.5338.00.01" },
      celdas: [{ encabezado: "CLAVE", valor: "060.725.5338.00.01" }],
    });
    expect(x[0].terminacion).toBeNull();
  });

  it("con la terminación en sus columnas (DIF y VAR), se junta; si no son dos dígitos, no se toca", () => {
    const de = (dif: Celda, variante: Celda) =>
      ejemplos([
        ["GPO", "GEN", "ESP", "DIF", "VAR", "DESCRIPCIÓN"],
        ["060", "725", "5338", dif, variante, "Pieza de prueba"],
        ["060", "725", "5338", dif, "02", "Pieza de prueba"],
      ])[0];
    const e = de("00", 1);
    expect(e).toMatchObject({
      terminacion: ".00.01",
      renglon: { clave: "060.725.5338", claveExcel: "060.725.5338.00.01" },
    });
    expect(e.celdas.map((c) => c.encabezado)).toEqual(["GPO", "GEN", "ESP", "DIF", "VAR"]);
    expect(de(1500, "01").renglon.claveExcel).toBe("060 · 725 · 5338");
  });

  it("al señalar otra columna cambian; una clave que no se armó se ve como venía", () => {
    const filas: Celda[][] = [
      ["CLAVE", "Artículo", "DESCRIPCIÓN"],
      ["060.046.0315", "X-1", "Pieza de prueba"],
    ];
    expect(ejemplos(filas)[0].renglon.clave).toBe("060.046.0315");
    const [e] = ejemplos(filas, { clave: { tipo: "una", col: 1 } });
    expect(e).toMatchObject({ trozos: null, ceros: 0, celdas: [{ valor: "X-1" }] });
    expect(ejemplos(filas, { clave: null })).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import {
  impideSeguir,
  leerRenglones,
  proponerLectura,
  type Celda,
  type HojaLeida,
  type LibroLeido,
} from "./excel";

/**
 * Muestra fija de libros inventados: todas las combinaciones de encabezados completos y abreviados,
 * precios que compiten, resúmenes, títulos, combinadas y orden de las columnas. De cada uno se sabe la
 * respuesta: o se lee completo sin preguntar, o se pregunta justo lo dudoso. Nunca otra cosa callada.
 */
const RENGLONES = Array.from({ length: 6 }, (_, i) => ({
  partes: ["060", String(46 + i * 97).padStart(3, "0"), String(15 + i * 1311).padStart(4, "0")],
  texto: `Pieza inventada ${"abcdef"[i].repeat(3)} de ${i + 2}.5 mm`,
  precio: 100 + i * 10.5,
}));
type Renglon = (typeof RENGLONES)[number] & { i: number };
type Columna = [encabezado: string, valor: (r: Renglon) => Celda];

const CLAVES: Record<string, Columna[]> = {
  CLAVE: [["CLAVE", (r) => r.partes.join(".")]],
  CLAVES: [["CLAVES", (r) => Number(r.partes.join(""))]],
  "CVE.": [["CVE.", (r) => r.partes.map(Number).join("-")]],
  CÓDIGO: [["CÓDIGO", (r) => r.partes.join("")]],
  completas: ["GRUPO", "GENÉRICO", "ESPECÍFICO"].map((t, k): Columna => [t, (r) => r.partes[k]]),
  abreviadas: ["GPO", "GEN", "ESP"].map((t, k): Columna => [t, (r) => Number(r.partes[k])]),
};
const DESCRIPCIONES = ["DESCRIPCIÓN", "DESC."];
/** Lo que compite por el precio; `duda`: no hay uno que diga claramente que es el unitario. */
const maximo: Columna = ["PRECIO MÁXIMO", (r) => r.precio * 2];
const PRECIOS: { columnas: Columna[]; duda?: boolean; sin?: boolean }[] = [
  { columnas: [["PRECIO UNITARIO", (r) => r.precio]] },
  { columnas: [["PRECIO", (r) => r.precio]] },
  { columnas: [], sin: true },
  { columnas: [["P. UNIT.", (r) => r.precio], maximo] },
  { columnas: [maximo, ["P.U.", (r) => `$ ${r.precio}`]] },
  {
    columnas: [
      ["PRECIO CON IVA", (r) => r.precio * 1.16],
      ["PRECIO SIN IVA", (r) => r.precio],
    ],
  },
  {
    columnas: [
      ["PRECIO TOTAL", (r) => r.precio * 9],
      ["PRECIO UNITARIO", (r) => r.precio],
    ],
  },
  { columnas: [maximo], duda: true },
  { columnas: [["PRECIO", (r) => r.precio], maximo], duda: true },
];
const EXTRAS: Columna[][] = [
  [],
  [
    ["NÚM. DE CLAVES", (r) => 3 + r.i],
    ["% DESC", () => "10%"],
    ["FECHA", () => "12/05/2026"],
    ["CLAVE DEL PROVEEDOR", (r) => `XP-${r.i}`],
  ],
];
const RESUMEN: HojaLeida = {
  nombre: "Resumen",
  oculta: false,
  combinadas: [],
  filas: [
    ["SISTEMA", "CLAVES", "DESCRIPCIÓN", "PRECIO UNITARIO"],
    ["Uno", 12, "Resumen de prueba uno", 1000],
    ["Dos", 30, "Resumen de prueba dos", 2000],
  ],
};

/** La hoja con cada columna del ancho dado (combinada, si es más de una), con o sin título encima. */
function hojaDe(columnas: Columna[], ancho: number, titulo: boolean): HojaLeida {
  const total = columnas.length * ancho;
  const fila = (valores: Celda[]) =>
    valores.flatMap((v) => [v, ...Array<Celda>(ancho - 1).fill(null)]);
  const filas = [
    ...(titulo ? [["ANEXO DE SISTEMAS CON SU CLAVE Y PRECIO"]] : []),
    fila(columnas.map(([t]) => t)),
    ...RENGLONES.map((r, i) => fila(columnas.map(([, valor]) => valor({ ...r, i })))),
  ];
  const combinadas = filas.flatMap((_, r) =>
    titulo && r === 0
      ? [{ r0: 0, c0: 0, r1: 0, c1: total - 1 }]
      : ancho > 1
        ? columnas.map((_, c) => ({ r0: r, c0: c * ancho, r1: r, c1: (c + 1) * ancho - 1 }))
        : [],
  );
  return { nombre: "Tabla", oculta: false, filas, combinadas };
}

describe.each(Object.keys(CLAVES))("libros inventados con la clave en %s", (cual) => {
  it.each(DESCRIPCIONES)("y %s", (descripcion) => {
    let libros = 0;
    for (const { columnas: precios, duda, sin } of PRECIOS)
      for (const extras of EXTRAS)
        for (const alReves of [false, true])
          for (const ancho of [1, 4])
            for (const titulo of [false, true])
              for (const resumen of ["no", "antes", "despues"]) {
                const principales: Columna[] = [[descripcion, (r) => r.texto], ...precios];
                const columnas = alReves
                  ? [...extras, ...principales.reverse(), ...CLAVES[cual]]
                  : [...CLAVES[cual], ...principales, ...extras];
                const tabla = hojaDe(columnas, ancho, titulo);
                const libro: LibroLeido = {
                  hojas:
                    resumen === "no"
                      ? [tabla]
                      : resumen === "antes"
                        ? [RESUMEN, tabla]
                        : [tabla, RESUMEN],
                };
                const caso = JSON.stringify([columnas.map(([t]) => t), ancho, titulo, resumen]);
                const l = proponerLectura(libro);
                expect(l && libro.hojas[l.hoja].nombre, caso).toBe("Tabla");
                const leido = leerRenglones(libro, l!);
                expect(impideSeguir(l!, leido), caso).toBe(
                  duda ? "Falta señalar la columna del precio" : null,
                );
                expect(
                  leido.renglones.map((r) => [r.clave, r.descripcion, r.precio]),
                  caso,
                ).toEqual(
                  RENGLONES.map((r) => [
                    r.partes.join("."),
                    r.texto,
                    duda || sin ? null : r.precio,
                  ]),
                );
                libros++;
              }
    expect(libros).toBe(432);
  });
});

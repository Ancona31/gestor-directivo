import { describe, expect, it } from "vitest";
import { alternarColumna, ordenarFilas, siguienteOrden, type ValorOrdenable } from "./tabla-orden";

interface Fila {
  id: string;
  nombre: string | null;
  edad?: number | null;
  ingreso?: Date;
  grave?: boolean;
}

const filas: Fila[] = [
  { id: "a", nombre: "Ñandú", edad: 40 },
  { id: "b", nombre: "Nube", edad: null },
  { id: "c", nombre: "álamo", edad: 7 },
  { id: "d", nombre: null, edad: 40 },
  { id: "e", nombre: "Zeta", edad: 81 },
];
const ids = (xs: Fila[]) => xs.map((f) => f.id).join("");

describe("ordenarFilas", () => {
  it("ordena texto con reglas del español (acentos, ñ) y vacíos al final", () => {
    expect(ids(ordenarFilas(filas, (f) => f.nombre, "asc"))).toBe("cbaed");
    expect(ids(ordenarFilas(filas, (f) => f.nombre, "desc"))).toBe("eabcd");
  });

  it("ordena números y deja los vacíos al final en ambas direcciones", () => {
    expect(ids(ordenarFilas(filas, (f) => f.edad, "asc"))).toBe("cadeb");
    expect(ids(ordenarFilas(filas, (f) => f.edad, "desc"))).toBe("eadcb");
  });

  it("es estable: los empates conservan el orden original", () => {
    const empates = ordenarFilas(filas, (f) => f.edad, "asc").filter((f) => f.edad === 40);
    expect(ids(empates)).toBe("ad");
  });

  it("ordena camas con número de forma natural", () => {
    const camas = ["Cama 10", "Cama 2", "Cama 1"].map((nombre, i) => ({ id: String(i), nombre }));
    expect(ordenarFilas(camas, (f) => f.nombre, "asc").map((f) => f.nombre)).toEqual([
      "Cama 1",
      "Cama 2",
      "Cama 10",
    ]);
  });

  it("ordena fechas y booleanos", () => {
    const conFechas: Fila[] = [
      { id: "x", nombre: "x", ingreso: new Date("2026-03-02"), grave: true },
      { id: "y", nombre: "y", ingreso: new Date("2026-01-15"), grave: false },
      { id: "z", nombre: "z", ingreso: new Date("2026-02-01"), grave: true },
    ];
    expect(ids(ordenarFilas(conFechas, (f) => f.ingreso, "asc"))).toBe("yzx");
    expect(ids(ordenarFilas(conFechas, (f) => f.grave, "desc"))).toBe("xzy");
  });

  it("trata NaN y cadena vacía como vacíos", () => {
    const raros = [
      { id: "1", v: Number.NaN as ValorOrdenable },
      { id: "2", v: 3 },
      { id: "3", v: "" },
    ];
    expect(ordenarFilas(raros, (f) => f.v, "asc").map((f) => f.id)).toEqual(["2", "1", "3"]);
  });

  it("no modifica el arreglo original", () => {
    const copia = [...filas];
    ordenarFilas(filas, (f) => f.nombre, "asc");
    expect(filas).toEqual(copia);
  });
});

describe("siguienteOrden", () => {
  it("cicla sin orden → asc → desc → sin orden", () => {
    const a = siguienteOrden(null, "edad");
    expect(a).toEqual({ clave: "edad", direccion: "asc" });
    const b = siguienteOrden(a, "edad");
    expect(b).toEqual({ clave: "edad", direccion: "desc" });
    expect(siguienteOrden(b, "edad")).toBeNull();
  });

  it("otra columna empieza en asc", () => {
    expect(siguienteOrden({ clave: "edad", direccion: "desc" }, "nombre")).toEqual({
      clave: "nombre",
      direccion: "asc",
    });
  });
});

describe("alternarColumna", () => {
  it("oculta y vuelve a mostrar", () => {
    expect(alternarColumna([], "edad", 4)).toEqual(["edad"]);
    expect(alternarColumna(["edad"], "edad", 4)).toEqual([]);
  });

  it("nunca oculta la última columna visible", () => {
    expect(alternarColumna(["a", "b"], "c", 3)).toEqual(["a", "b"]);
  });
});

import { describe, expect, it } from "vitest";
import {
  columnasPara,
  listaDeNavegacion,
  posicionEnLista,
  repartirEnColumnas,
} from "./tarjeta-paciente";

describe("lista para pasar de paciente", () => {
  it("respeta el orden de la pantalla y quita repetidos", () => {
    expect(listaDeNavegacion(["c", "a", "c", "b"], "a")).toEqual(["c", "a", "b"]);
  });
  it("el abierto que ya no está en la lista va al principio", () => {
    expect(listaDeNavegacion(["a", "b"], "z")).toEqual(["z", "a", "b"]);
  });
  it("posición y vecinos, sin dar la vuelta", () => {
    expect(posicionEnLista(["a", "b", "c"], "b")).toEqual({
      indice: 1,
      total: 3,
      anterior: "a",
      siguiente: "c",
    });
    expect(posicionEnLista(["a", "b", "c"], "a").anterior).toBeNull();
    expect(posicionEnLista(["a", "b", "c"], "c").siguiente).toBeNull();
    expect(posicionEnLista(["a"], "a")).toMatchObject({ anterior: null, siguiente: null });
  });
});

describe("retícula pareja", () => {
  it("columnas según el ancho", () => {
    expect(columnasPara(1000)).toBe(3);
    expect(columnasPara(700)).toBe(2);
    expect(columnasPara(390)).toBe(1);
  });
  it("cada bloque, en orden, a la columna más baja", () => {
    const { lugares, alto } = repartirEnColumnas([100, 50, 60, 30], 2, 10);
    expect(lugares).toEqual([
      { columna: 0, arriba: 0 },
      { columna: 1, arriba: 0 },
      { columna: 1, arriba: 60 },
      { columna: 0, arriba: 110 },
    ]);
    expect(alto).toBe(140);
  });
  it("una columna: uno debajo de otro", () => {
    const { lugares, alto } = repartirEnColumnas([10, 0, 20], 1, 12);
    expect(lugares.map((l) => l.arriba)).toEqual([0, 22, 34]);
    expect(alto).toBe(54);
  });
});

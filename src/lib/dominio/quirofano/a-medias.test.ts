import { describe, expect, it } from "vitest";
import { crearAMedias } from "./a-medias";

describe("lo escrito a medias", () => {
  it("guarda lo que se veía al empezar, aunque la ficha se vuelva a leer", () => {
    let veces = 0;
    const m = crearAMedias<"nombre" | "cargo">(() => (veces += 1));
    m.escribir("nombre", "De Be", "Uno");
    m.escribir("nombre", "De Beto", "De Ana");
    expect(m.de("nombre")).toEqual({ texto: "De Beto", visto: "Uno" });
    expect(m.de("cargo")).toBeUndefined();
    expect(veces).toBe(2);
  });
  it("al quedar guardado sale, salvo lo que se siguió escribiendo", () => {
    const m = crearAMedias<"nombre">(() => undefined);
    m.escribir("nombre", "Dos", "Uno");
    m.quedo("nombre", "Dos", "Dos");
    expect(m.de("nombre")).toBeUndefined();
    m.escribir("nombre", "Tres", "Dos");
    m.escribir("nombre", "Tres y más", "Dos");
    m.quedo("nombre", "Tres", "Tres");
    expect(m.de("nombre")).toEqual({ texto: "Tres y más", visto: "Tres" });
  });
  it("«Dejar…» enseña lo de la otra persona", () => {
    const m = crearAMedias<"nombre">(() => undefined);
    m.escribir("nombre", "Mío", "Uno");
    m.dejar("nombre", "De Ana");
    expect(m.de("nombre")).toEqual({ texto: "De Ana", visto: "De Ana" });
  });
});

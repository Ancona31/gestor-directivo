import { beforeEach, describe, expect, it } from "vitest";
import { guardarBorrador, leerBorradores, quitarBorrador } from "./borradores";

class Almacen {
  m = new Map<string, string>();
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
}

describe("borradores", () => {
  beforeEach(() => {
    (globalThis as unknown as { window: unknown }).window = {
      sessionStorage: new Almacen(),
      localStorage: new Almacen(),
    };
  });

  it("guarda, lista del más reciente al más viejo, caduca y se quita", () => {
    guardarBorrador(
      "ingreso:a",
      { id: "1", titulo: "T", detalle: "D", version: 1, datos: { x: 1 } },
      { ahora: 1000, vida: 500 },
    );
    guardarBorrador(
      "ingreso:a",
      { id: "2", titulo: "T", detalle: "D", version: 1, datos: { x: 2 } },
      { ahora: 1200, vida: 500 },
    );
    expect(leerBorradores("ingreso:a", 1, { ahora: 1300 }).map((b) => b.id)).toEqual(["2", "1"]);
    expect(leerBorradores("ingreso:a", 1, { ahora: 1600 }).map((b) => b.id)).toEqual(["2"]);
    expect(leerBorradores("ingreso:a", 2, { ahora: 1300 })).toEqual([]);
    expect(leerBorradores("ingreso:otra", 1, { ahora: 1300 })).toEqual([]);
    quitarBorrador("ingreso:a", "2");
    expect(leerBorradores("ingreso:a", 1, { ahora: 1300 })).toEqual([]);
  });

  it("sin almacenamiento no falla", () => {
    (globalThis as unknown as { window: unknown }).window = {
      get sessionStorage(): Storage {
        throw new Error("bloqueado");
      },
    };
    expect(() =>
      guardarBorrador("x", { id: "1", titulo: "", detalle: "", version: 1, datos: null }),
    ).not.toThrow();
    expect(leerBorradores("x", 1)).toEqual([]);
  });
});

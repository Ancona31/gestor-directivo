import { afterEach, describe, expect, it, vi } from "vitest";
import { medirNombres, type NombrePorMedir } from "./NombrePaciente";

/** Un diseño de mentira: leer después de escribir lo recalcula (y se cuenta). */
function pantalla() {
  let sucio = true;
  const cuenta = { recalculos: 0 };
  const leer = <T>(v: T): T => {
    if (sucio) cuenta.recalculos++;
    sucio = false;
    return v;
  };
  const nombre = (completo: number, corto: number, disponible: number, conectado = true) => {
    let claseResto = "sr-only";
    const resto = {
      get className() {
        return claseResto;
      },
      set className(v: string) {
        claseResto = v;
        sucio = true;
      },
    };
    let css = "color: red";
    const el = {
      isConnected: conectado,
      style: {
        get cssText() {
          return css;
        },
        set cssText(v: string) {
          css = v;
          sucio = true;
        },
      },
      querySelector: () => resto,
      getBoundingClientRect: () =>
        leer({ width: claseResto === "sr-only" ? corto : completo, height: 44 }),
    };
    const contenedor = { getBoundingClientRect: () => leer({ width: disponible }) };
    const n = { el, contenedor, alMedir: () => undefined } as unknown as NombrePorMedir;
    return { n, estado: () => ({ css, claseResto }) };
  };
  return { nombre, cuenta };
}

vi.stubGlobal("getComputedStyle", () => ({}));
afterEach(() => vi.clearAllMocks());

describe("medir los nombres juntos", () => {
  it("tres recálculos en total, haya los que haya, y todo queda como estaba", () => {
    const { nombre, cuenta } = pantalla();
    const lista = Array.from({ length: 40 }, () => nombre(300, 150, 200));
    const r = medirNombres(lista.map((x) => x.n));
    expect(cuenta.recalculos).toBe(3);
    expect(r).toHaveLength(40);
    for (const x of lista) expect(x.estado()).toEqual({ css: "color: red", claseResto: "sr-only" });
  });

  it("a cada quien su forma; lo oculto o ya quitado se queda sin medir", () => {
    const { nombre } = pantalla();
    const [cabe, corto, dos] = [
      nombre(180, 140, 200),
      nombre(300, 150, 200),
      nombre(400, 260, 200),
    ];
    const oculto = nombre(300, 150, 0);
    const quitado = nombre(300, 150, 200, false);
    const r = medirNombres([cabe, corto, oculto, dos, quitado].map((x) => x.n));
    expect(r.map((x) => x.forma)).toEqual(["completo", "corto", "dos-renglones"]);
    expect(r.map((x) => x.nombre)).toEqual([cabe.n, corto.n, dos.n]);
  });
});

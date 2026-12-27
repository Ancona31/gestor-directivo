import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { controlDePapel, imprimirHojas, limpiarImpresion, soltarImpresion } from "./entrega";
import type { HojaDibujada } from "./pdf";

/** Una página mínima: lo que se agrega, si sigue ahí y cuándo se decodifican sus imágenes. */
class Nodo {
  isConnected = false;
  textContent = "";
  src = "";
  alt = "";
  complete = true;
  naturalWidth = 10;
  constructor(readonly tipo: string) {}
  setAttribute() {}
  append() {}
  remove() {
    this.isConnected = false;
  }
  decode = () => decodificar;
}
let decodificar: Promise<void>;
let nodos: Nodo[];
let imprimio: () => void;
const print = vi.fn();
const enPagina = () => nodos.filter((n) => n.isConnected).map((n) => n.tipo);
const HOJA = { url: "blob:1", anchoPt: 612, altoPt: 792 } as HojaDibujada;

beforeEach(() => {
  decodificar = Promise.resolve();
  nodos = [];
  const agregar = { append: (n: Nodo) => void (n.isConnected = true) };
  const oyentes = new Map<string, Set<() => void>>();
  vi.stubGlobal("document", {
    createElement: (tipo: string) => {
      const n = new Nodo(tipo);
      nodos.push(n);
      return n;
    },
    head: agregar,
    body: agregar,
    querySelectorAll: () => nodos.filter((n) => n.isConnected),
  });
  imprimio = () => oyentes.get("beforeprint")?.forEach((f) => f());
  print.mockReset().mockImplementation(() => imprimio());
  vi.stubGlobal("window", {
    addEventListener: (q: string, f: () => void) =>
      oyentes.set(q, (oyentes.get(q) ?? new Set()).add(f)),
    removeEventListener: (q: string, f: () => void) => oyentes.get(q)?.delete(f),
    setTimeout: (f: () => void, ms: number) => setTimeout(f, ms),
    print,
  });
});
afterEach(() => {
  limpiarImpresion();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("cerrar la hoja mientras se imprime", () => {
  it("cerrada mientras se decodifican las imágenes: no se imprime ni queda nada en la página", async () => {
    let soltar = () => {};
    decodificar = new Promise((r) => (soltar = r));
    const papel = controlDePapel();
    const sale = imprimirHojas([HOJA], papel.senal());
    papel.cerrar();
    soltar();
    await expect(sale).rejects.toThrow();
    expect(print).not.toHaveBeenCalled();
    expect(enPagina()).toEqual([]);
  });

  it("cerrada antes de empezar: no se imprime", async () => {
    const papel = controlDePapel();
    const senal = papel.senal();
    papel.cerrar();
    await expect(imprimirHojas([HOJA], senal)).rejects.toThrow();
    expect(print).not.toHaveBeenCalled();
  });

  it("abierta otra vez, la nueva sí imprime", async () => {
    const papel = controlDePapel();
    papel.cerrar();
    await expect(imprimirHojas([HOJA], papel.senal())).resolves.toBe("abierto");
    expect(print).toHaveBeenCalledTimes(1);
  });

  it("cerrada con el diálogo abierto: sus hojas se quedan, y se dice que salió", async () => {
    vi.useFakeTimers();
    // Safari y Firefox: `print()` regresa antes de abrir el diálogo.
    print.mockImplementation(() => undefined);
    const papel = controlDePapel();
    const sale = imprimirHojas([HOJA], papel.senal());
    await vi.advanceTimersByTimeAsync(100);
    expect(print).toHaveBeenCalledTimes(1);
    papel.cerrar();
    expect(enPagina()).toEqual(["style", "div"]);
    imprimio();
    await vi.advanceTimersByTimeAsync(200);
    await expect(sale).resolves.toBe("abierto");
    soltarImpresion();
    expect(enPagina()).toEqual(["style", "div"]);
    limpiarImpresion();
    expect(enPagina()).toEqual([]);
  });

  it("si el navegador no abrió el diálogo, no queda nada", async () => {
    vi.useFakeTimers();
    print.mockImplementation(() => undefined);
    const sale = imprimirHojas([HOJA], controlDePapel().senal());
    await vi.advanceTimersByTimeAsync(3_000);
    await expect(sale).resolves.toBe("sin_dialogo");
    expect(enPagina()).toEqual([]);
  });
});

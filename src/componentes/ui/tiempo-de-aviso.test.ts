import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SEGUNDO_TOQUE_MS } from "./segundo-toque";
import { cerrarDesdeQueVuelve, elegirDelAviso, type Vuelta } from "./tiempo-de-aviso";

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal(
    "window",
    Object.assign(new EventTarget(), {
      setTimeout: (f: () => void, ms: number) => setTimeout(f, ms),
      clearTimeout: (n: number) => clearTimeout(n),
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("el tiempo del aviso, desde que la persona vuelve", () => {
  const vuelve = () => window.dispatchEvent(new Event("pointermove"));
  const aviso = {};

  it("vuelve, la pantalla se redibuja y el aviso se va solo, a su hora", () => {
    const memoria: { current: Vuelta | null } = { current: null };
    const antes = vi.fn();
    const despues = vi.fn();
    const soltar = cerrarDesdeQueVuelve(memoria, aviso, 9000, antes);
    vi.advanceTimersByTime(60_000);
    vuelve();
    vi.advanceTimersByTime(5000);
    soltar();
    cerrarDesdeQueVuelve(memoria, aviso, 9000, despues);
    vi.advanceTimersByTime(3999);
    expect(despues).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(despues).toHaveBeenCalledOnce();
    expect(antes).not.toHaveBeenCalled();
  });

  it("redibujada antes de que vuelva, sigue esperando", () => {
    const memoria: { current: Vuelta | null } = { current: null };
    const cerrar = vi.fn();
    cerrarDesdeQueVuelve(memoria, aviso, 9000, cerrar)();
    cerrarDesdeQueVuelve(memoria, aviso, 9000, cerrar);
    vi.advanceTimersByTime(60_000);
    expect(cerrar).not.toHaveBeenCalled();
    vuelve();
    vi.advanceTimersByTime(9000);
    expect(cerrar).toHaveBeenCalledOnce();
  });

  it("un aviso nuevo, aunque sustituya al que estaba, espera a que vuelva", () => {
    const memoria: { current: Vuelta | null } = { current: null };
    const soltar = cerrarDesdeQueVuelve(memoria, aviso, 9000, vi.fn());
    vuelve();
    soltar();
    const cerrar = vi.fn();
    cerrarDesdeQueVuelve(memoria, {}, 9000, cerrar);
    vi.advanceTimersByTime(60_000);
    expect(cerrar).not.toHaveBeenCalled();
  });
});

describe("elegir una de las salidas del aviso", () => {
  const toque = { clientX: 100, clientY: 50, detail: 1 };
  const tocar = () =>
    window.dispatchEvent(Object.assign(new Event("click", { cancelable: true }), toque));

  it("el segundo toque no cae en lo que está atrás; cierra antes de hacer lo elegido", () => {
    const orden: string[] = [];
    elegirDelAviso(
      { ...toque, stopPropagation: () => orden.push("suyo") },
      () => orden.push(`cierra, ${tocar() ? "pasa" : "no pasa"} el segundo`),
      () => orden.push("elige"),
    );
    expect(orden).toEqual(["suyo", "cierra, no pasa el segundo", "elige"]);
    expect(tocar()).toBe(false);
    vi.advanceTimersByTime(SEGUNDO_TOQUE_MS);
    expect(tocar()).toBe(true);
  });
});

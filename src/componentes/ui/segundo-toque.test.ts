import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SEGUNDO_TOQUE_MS, sinSegundoToque } from "./segundo-toque";

/** Sin navegador: `window` es un EventTarget con los relojes de la prueba. Contesta si el toque llegó. */
const tocar = (x: number, y: number, detail = 1) =>
  window.dispatchEvent(
    Object.assign(new Event("click", { cancelable: true }), { clientX: x, clientY: y, detail }),
  );

describe("sinSegundoToque", () => {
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

  it("no cuenta el segundo toque ahí mismo; después, sí", () => {
    sinSegundoToque({ clientX: 100, clientY: 50, detail: 1 });
    expect(tocar(108, 44)).toBe(false);
    expect(tocar(100, 50)).toBe(false);
    vi.advanceTimersByTime(SEGUNDO_TOQUE_MS);
    expect(tocar(100, 50)).toBe(true);
  });

  it("si en medio se tocó en otro lugar, regresar aquí es a propósito", () => {
    sinSegundoToque({ clientX: 100, clientY: 50, detail: 1 });
    expect(tocar(200, 50)).toBe(true);
    expect(tocar(100, 50)).toBe(true);
  });

  it("con el teclado no detiene nada", () => {
    sinSegundoToque({ clientX: 0, clientY: 0, detail: 0 });
    expect(tocar(0, 0)).toBe(true);
    sinSegundoToque({ clientX: 100, clientY: 50, detail: 1 });
    expect(tocar(100, 50, 0)).toBe(true);
  });
});

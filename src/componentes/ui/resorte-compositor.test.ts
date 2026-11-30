import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ResorteCompositor } from "./resorte-compositor";

/** Elemento falso: estilo en línea y una animación que el compositor "corre" a mano. */
function elementoFalso() {
  const anims: {
    playState: string;
    currentTime: number;
    onfinish: (() => void) | null;
    cancel: () => void;
    cuadros: Keyframe[];
  }[] = [];
  const el = {
    style: { transform: "", opacity: "" },
    animate(cuadros: Keyframe[]) {
      const a = {
        playState: "running",
        currentTime: 0,
        onfinish: null as (() => void) | null,
        cuadros,
        cancel() {
          a.playState = "idle";
        },
      };
      anims.push(a);
      return a;
    },
  };
  return { el: el as unknown as HTMLElement, anims };
}

const estilo = (x: number) => ({ opacity: x.toFixed(2), transform: `translateX(${x * 10}px)` });

describe("ResorteCompositor: el estado lo fija el estilo, la animación solo decora", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("al arrancar, el destino ya queda en línea (la animación empieza en el origen)", () => {
    const { el, anims } = elementoFalso();
    const r = new ResorteCompositor(0, { amortiguacion: 1, respuesta: 0.38 }, () => [
      { el, estilo },
    ]);
    r.ir(1);
    expect(el.style.opacity).toBe("1.00");
    expect(anims).toHaveLength(1);
    expect(anims[0].cuadros[0].opacity).toBe("0.00");
  });

  it("si alguien cancela la animación, se ve el destino y el reposo llega por respaldo", () => {
    const { el, anims } = elementoFalso();
    const reposo = vi.fn();
    const r = new ResorteCompositor(1, { amortiguacion: 1, respuesta: 0.38 }, () => [
      { el, estilo },
    ]);
    r.ir(0, { alReposo: reposo });
    anims[0].cancel(); // p. ej. WebKit o un getAnimations().cancel() ajeno
    expect(r.x).toBe(0);
    expect(el.style.opacity).toBe("0.00");
    vi.advanceTimersByTime(3000);
    expect(reposo).toHaveBeenCalledTimes(1);
    expect(r.moviendo).toBe(false);
  });

  it("si `finish` nunca llega, el reposo se cumple igual (y una sola vez)", () => {
    const { el, anims } = elementoFalso();
    const reposo = vi.fn();
    const r = new ResorteCompositor(0, { amortiguacion: 1, respuesta: 0.38 }, () => [
      { el, estilo },
    ]);
    r.ir(1, { alReposo: reposo });
    anims[0].playState = "finished";
    anims[0].currentTime = 10_000;
    vi.advanceTimersByTime(3000);
    anims[0].onfinish?.();
    expect(reposo).toHaveBeenCalledTimes(1);
  });

  it("pausada a propósito, el respaldo espera", () => {
    const { el, anims } = elementoFalso();
    const reposo = vi.fn();
    const r = new ResorteCompositor(0, { amortiguacion: 1, respuesta: 0.38 }, () => [
      { el, estilo },
    ]);
    r.ir(1, { alReposo: reposo });
    anims[0].playState = "paused";
    vi.advanceTimersByTime(5000);
    expect(reposo).not.toHaveBeenCalled();
    expect(r.moviendo).toBe(true);
  });
});

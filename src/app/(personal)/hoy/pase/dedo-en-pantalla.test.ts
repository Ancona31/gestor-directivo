import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { hayDedo, seguirElDedo } from "./dedo-en-pantalla";

/** El dedo en la pantalla: lo que se tocó puede desaparecer antes de soltarlo. */
const documento = new EventTarget();
let dejar: () => void;

/** El toque ocurre en `en`; `llegaA` son los que lo reciben (al documento, solo si sigue ahí). */
function toque(tipo: string, en: EventTarget, llegaA: EventTarget[], quedan = 0) {
  for (const x of llegaA) {
    const e = new Event(tipo);
    const dedos = { length: quedan };
    Object.defineProperties(e, {
      target: { value: en },
      touches: { value: dedos },
      targetTouches: { value: dedos },
    });
    x.dispatchEvent(e);
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("document", documento);
  dejar = seguirElDedo(() => undefined);
});
afterEach(() => {
  dejar();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

for (const fin of ["touchend", "touchcancel"])
  it(`${fin}: si lo tocado ya no está, también se entera de que soltaron`, () => {
    const boton = new EventTarget();
    toque("touchstart", boton, [documento], 1);
    expect(hayDedo()).toBe(true);
    toque(fin, boton, [boton]);
    vi.runAllTimers();
    expect(hayDedo()).toBe(false);
  });

it("con otro dedo todavía puesto, espera al último; y al terminar no deja escuchas", () => {
  const boton = new EventTarget();
  const quitar = vi.spyOn(boton, "removeEventListener");
  toque("touchstart", boton, [documento], 1);
  toque("touchend", boton, [boton], 1);
  vi.runAllTimers();
  expect(hayDedo()).toBe(true);
  toque("touchend", boton, [boton]);
  vi.runAllTimers();
  expect(hayDedo()).toBe(false);
  expect(quitar.mock.calls.map(([t]) => t).sort()).toEqual(["touchcancel", "touchend"]);
});

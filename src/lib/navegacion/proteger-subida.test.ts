import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ocupacionesEnCurso } from "./momento-seguro";
import { protegerSubida } from "./proteger-subida";

let ventana: EventTarget;
/** ¿El navegador preguntaría antes de cerrar? */
const pregunta = () => {
  const e = new Event("beforeunload", { cancelable: true });
  ventana.dispatchEvent(e);
  return e.defaultPrevented;
};

beforeEach(() => {
  vi.useFakeTimers();
  ventana = new EventTarget();
  vi.stubGlobal("window", ventana);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("mientras quede una subida: la app no se recarga sola y se pregunta antes de cerrar", () => {
  expect(pregunta()).toBe(false);
  const a = protegerSubida();
  const b = protegerSubida();
  expect(ocupacionesEnCurso().subida).toBe(2);
  a();
  a();
  expect([ocupacionesEnCurso().subida, pregunta()]).toEqual([1, true]);
  b();
  expect([ocupacionesEnCurso().subida, pregunta()]).toEqual([0, false]);
});

it("no estorba al bloqueo por inactividad: sin toques recientes no pregunta", () => {
  const soltar = protegerSubida();
  vi.advanceTimersByTime(60_000);
  expect(pregunta()).toBe(false);
  ventana.dispatchEvent(new Event("pointerdown"));
  expect(pregunta()).toBe(true);
  soltar();
});

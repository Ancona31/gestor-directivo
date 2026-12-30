import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crearEsperados, ESPERA_MS } from "./esperados";

describe("lo que se espera ver de los actos de esta pantalla", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const voy = { acto: "voy_yo", id: "1" } as const;

  it("si nunca contesta, se deja de esperar", () => {
    const e = crearEsperados();
    e.esperar(voy);
    vi.advanceTimersByTime(ESPERA_MS - 1);
    expect(e.ver().lista).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(e.ver().lista).toHaveLength(0);
  });
  it("al contestar empieza a contar, aunque haya tardado", () => {
    const e = crearEsperados();
    const espera = e.esperar(voy);
    vi.advanceTimersByTime(3 * ESPERA_MS);
    espera.guardado();
    vi.advanceTimersByTime(ESPERA_MS - 1);
    expect(e.ver()).toEqual({ lista: [{ ...voy, n: 1 }], actos: 1 });
    vi.advanceTimersByTime(1);
    expect(e.ver().lista).toHaveLength(0);
  });
  it("si falla o se deshace, ya no se espera; cuántos ha habido no baja", () => {
    const e = crearEsperados();
    e.esperar(voy).fallo();
    e.esperar({ acto: "hecho", id: "1" });
    e.esperar({ acto: "hecho", id: "2" });
    e.olvidarHecho("1");
    expect(e.ver().lista.map((x) => "id" in x && x.id)).toEqual(["2"]);
    expect(e.ver().actos).toBe(3);
  });
});

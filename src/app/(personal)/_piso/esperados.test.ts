import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crearEsperados, EN_CAMINO_MS, ESPERA_MS } from "./esperados";

describe("lo que se espera ver de los actos de esta pantalla", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const foto = { acto: "foto", id: "1" } as const;

  it("mientras se guarda, sigue; al contestar empieza a contar y luego caduca", () => {
    const e = crearEsperados();
    const espera = e.esperar(foto);
    vi.advanceTimersByTime(3 * ESPERA_MS);
    expect(e.ver().lista).toHaveLength(1);
    espera.guardado();
    vi.advanceTimersByTime(ESPERA_MS - 1);
    expect(e.ver().lista).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(e.ver().lista).toHaveLength(0);
  });
  it("si nunca contesta, hay un tope", () => {
    const e = crearEsperados();
    e.esperar(foto);
    vi.advanceTimersByTime(EN_CAMINO_MS - 1);
    expect(e.ver().lista).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(e.ver().lista).toHaveLength(0);
  });
  it("si falla o se deshace, ya no se espera; cuántos ha habido no baja", () => {
    const e = crearEsperados();
    e.esperar(foto).fallo();
    e.esperarYa({ acto: "hecho", id: "1" });
    e.esperarYa({ acto: "hecho", id: "2" });
    e.olvidarHecho("1");
    expect(e.ver().lista.map((x) => "id" in x && x.id)).toEqual(["2"]);
    vi.advanceTimersByTime(ESPERA_MS);
    expect(e.ver()).toEqual({ lista: [], actos: 3 });
  });
});

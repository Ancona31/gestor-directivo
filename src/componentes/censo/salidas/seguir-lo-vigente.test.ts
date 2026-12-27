import { describe, expect, it } from "vitest";
import { flujoInicial, hayContestado, seguirLoVigente } from "./seguir-lo-vigente";
import type { Respuestas } from "./flujo-salidas";

const LISTO: Respuestas = { tipo: "alta", hora: "ahora" };
const EN_EVOLUCION: Respuestas = { hora: "ahora" };
/** Como el egreso: tipo, y con él, cómo se va. */
const pasos = (a: Respuestas) => [
  { id: "tipo" },
  ...(a.tipo ? [{ id: "medio" }] : []),
  { id: "hora" },
  { id: "pend" },
];
const ids = (a: Respuestas) => pasos(a).map((p) => p.id);

describe("lo precargado sigue a lo que hay ahora", () => {
  it("sin contestar nada: se vuelve a preguntar, y no cuenta como contestado", () => {
    const f = flujoInicial(ids(LISTO), LISTO);
    expect(f.actual).toBe("medio");
    const r = seguirLoVigente({ a: LISTO, f }, LISTO, EN_EVOLUCION, pasos);
    expect(r.a).toEqual(EN_EVOLUCION);
    expect(r.f.actual).toBe("tipo");
    expect(hayContestado(r.a, EN_EVOLUCION, r.f)).toBe(false);
  });
  it("con algo contestado: solo se suelta lo precargado y se va a preguntarlo", () => {
    const f = {
      ...flujoInicial(ids(LISTO), LISTO),
      actual: "pend",
      historial: ["medio"],
    };
    f.marcas = { ...f.marcas, medio: "hecho" };
    const r = seguirLoVigente(
      { a: { ...LISTO, medio: "ambulancia" }, f },
      LISTO,
      EN_EVOLUCION,
      pasos,
    );
    expect(r.a.tipo).toBeUndefined();
    expect(r.a.medio).toBe("ambulancia");
    expect(r.f.actual).toBe("tipo");
    expect(r.soltadas).toEqual({ tipo: "alta" });
  });
  it("lo que la persona eligió se queda, aunque sea lo mismo que venía puesto", () => {
    const base = { ...flujoInicial(ids(LISTO), LISTO), historial: ["tipo"] };
    for (const [tipo, marca] of [
      ["traslado", "previo"],
      ["alta", "hecho"],
    ] as const) {
      const f = { ...base, marcas: { ...base.marcas, tipo: marca } };
      const r = seguirLoVigente({ a: { ...LISTO, tipo }, f }, LISTO, EN_EVOLUCION, pasos);
      expect(r.a.tipo).toBe(tipo);
      expect(r.f.actual).toBe("medio");
    }
  });
  it("ya estaba listo: lo precargado llega sin preguntarse", () => {
    const f = flujoInicial(ids(EN_EVOLUCION), EN_EVOLUCION);
    const r = seguirLoVigente({ a: EN_EVOLUCION, f }, EN_EVOLUCION, LISTO, pasos);
    expect(r.a).toEqual(LISTO);
    expect(r.f.actual).toBe("medio");
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  epocaDeModulos,
  llegoRefresco,
  modulosDe,
  olvidarModulos,
  olvidarPorCambioPropio,
  recordarModulo,
  empezarRelectura,
  ultimoDeModulo,
  vieneRefrescoAjeno,
} from "./memoria-de-modulos";

const ultimo = (d: string) => ultimoDeModulo(d)?.nodo ?? null;
const ver = (d: string, nodo = "pantalla") => recordarModulo(d, nodo, epocaDeModulos());

beforeEach(() => {
  vi.useFakeTimers();
  olvidarModulos();
});
afterEach(() => vi.useRealTimers());

describe("lo último de cada módulo", () => {
  it("se recuerda por dirección completa: otro paciente o filtro es otra pantalla", () => {
    modulosDe("ana|ortopedia", true);
    ver("/censo", "censo");
    ver("/censo?paciente=1", "censo con ficha");
    expect(ultimo("/censo")).toBe("censo");
    expect(ultimo("/censo?paciente=1")).toBe("censo con ficha");
    expect(ultimo("/censo?paciente=2")).toBeNull();
  });

  it("al bloquear o salir no queda nada, ni entra lo que se había leído antes", () => {
    modulosDe("ana|ortopedia", true);
    ver("/hoy");
    const antes = epocaDeModulos();
    olvidarModulos();
    expect(ultimo("/hoy")).toBeNull();
    modulosDe("luis|ortopedia", true);
    recordarModulo("/hoy", "lo de Ana", antes);
    expect(ultimo("/hoy")).toBeNull();
  });

  it("otra persona, o la misma en otro servicio: lo de antes no existe", () => {
    modulosDe("ana|ortopedia", true);
    ver("/hoy");
    modulosDe("ana|ortopedia", true);
    expect(ultimo("/hoy")).toBe("pantalla");
    modulosDe("ana|cirugia", true);
    expect(ultimo("/hoy")).toBeNull();
    ver("/hoy");
    modulosDe("luis|cirugia", true);
    expect(ultimo("/hoy")).toBeNull();
  });

  it("sin saber de quién es, si faltó algo por leer o en el modo uno por uno, no se recuerda", () => {
    ver("/hoy");
    expect(ultimo("/hoy")).toBeNull();
    modulosDe("ana|ortopedia", false);
    ver("/hoy");
    expect(ultimo("/hoy")).toBeNull();
    modulosDe("ana|ortopedia", true);
    ver("/pendientes?vista=modo");
    expect(ultimo("/pendientes?vista=modo")).toBeNull();
  });

  it("lo de antes de lo que uno guardó no se enseña; lo que relee el en vivo por otros, sí", () => {
    modulosDe("ana|ortopedia", true);
    ver("/hoy");
    vieneRefrescoAjeno();
    llegoRefresco();
    ver("/censo");
    expect(ultimo("/hoy")).toBe("pantalla");
    llegoRefresco();
    ver("/censo", "censo ya guardado");
    expect(ultimo("/hoy")).toBeNull();
    expect(ultimo("/censo")).toBe("censo ya guardado");
    olvidarPorCambioPropio();
    expect(ultimo("/censo")).toBeNull();
  });

  it("lo de hace más de 15 minutos no se enseña", () => {
    modulosDe("ana|ortopedia", true);
    ver("/hoy");
    vi.advanceTimersByTime(15 * 60_000);
    expect(ultimo("/hoy")).toBe("pantalla");
    vi.advanceTimersByTime(1);
    expect(ultimo("/hoy")).toBeNull();
  });

  it("no toca el almacenamiento del navegador", async () => {
    const { readFileSync } = await import("node:fs");
    for (const f of ["memoria-de-modulos.ts", "AlInstante.tsx", "pendientes-en-camino.ts"])
      expect(readFileSync(new URL(f, import.meta.url), "utf8")).not.toMatch(
        /localStorage|sessionStorage|indexedDB|caches\./,
      );
  });
});

describe("lo que una pantalla vuelve a leer sin pedirse de nuevo", () => {
  const releer = (d: string, datos: string) => empezarRelectura()(d, "nodo", datos);
  beforeEach(() => modulosDe("ana|ortopedia", true));

  it("se recuerda junto a su nodo, y una página nueva lo reemplaza", () => {
    ver("/quirofano", "nodo");
    releer("/quirofano", "releído");
    expect(ultimoDeModulo("/quirofano")).toMatchObject({ nodo: "nodo", datos: "releído" });
    ver("/quirofano", "página nueva");
    expect(ultimoDeModulo("/quirofano")?.datos).toBeUndefined();
  });

  it("después de guardar algo solo vale lo que se empezó a leer después", () => {
    const antes = empezarRelectura();
    olvidarPorCambioPropio();
    antes("/quirofano", "nodo", "de antes de guardar");
    expect(ultimoDeModulo("/quirofano")).toBeNull();
    releer("/quirofano", "ya con lo guardado");
    expect(ultimoDeModulo("/quirofano")?.datos).toBe("ya con lo guardado");
  });

  it("si cambió la persona o se bloqueó mientras leía, no se recuerda", () => {
    const antes = empezarRelectura();
    modulosDe("luis|ortopedia", true);
    antes("/quirofano", "nodo", "de ana");
    const deLuis = empezarRelectura();
    olvidarModulos();
    deLuis("/quirofano", "nodo", "de luis");
    releer("/quirofano", "sin nadie");
    expect(ultimoDeModulo("/quirofano")).toBeNull();
  });

  it("también caduca", () => {
    releer("/quirofano", "releído");
    vi.advanceTimersByTime(15 * 60_000 + 1);
    expect(ultimoDeModulo("/quirofano")).toBeNull();
  });

  it("la que llega con alguien tomado no se recuerda", () => {
    ver("/quirofano?vista=dia&programar=1");
    releer("/quirofano?programar=1", "x");
    expect(ultimoDeModulo("/quirofano?vista=dia&programar=1")).toBeNull();
    expect(ultimoDeModulo("/quirofano?programar=1")).toBeNull();
  });
});

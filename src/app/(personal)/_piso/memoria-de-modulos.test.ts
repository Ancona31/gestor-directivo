import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  epocaDeModulos,
  llegoRefresco,
  modulosDe,
  olvidarModulos,
  olvidarPorCambioPropio,
  recordarModulo,
  ultimoDeModulo,
  vieneRefrescoAjeno,
} from "./memoria-de-modulos";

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
    expect(ultimoDeModulo("/censo")).toBe("censo");
    expect(ultimoDeModulo("/censo?paciente=1")).toBe("censo con ficha");
    expect(ultimoDeModulo("/censo?paciente=2")).toBeNull();
  });

  it("al bloquear o salir no queda nada, ni entra lo que se había leído antes", () => {
    modulosDe("ana|ortopedia", true);
    ver("/hoy");
    const antes = epocaDeModulos();
    olvidarModulos();
    expect(ultimoDeModulo("/hoy")).toBeNull();
    modulosDe("luis|ortopedia", true);
    recordarModulo("/hoy", "lo de Ana", antes);
    expect(ultimoDeModulo("/hoy")).toBeNull();
  });

  it("otra persona, o la misma en otro servicio: lo de antes no existe", () => {
    modulosDe("ana|ortopedia", true);
    ver("/hoy");
    modulosDe("ana|ortopedia", true);
    expect(ultimoDeModulo("/hoy")).toBe("pantalla");
    modulosDe("ana|cirugia", true);
    expect(ultimoDeModulo("/hoy")).toBeNull();
    ver("/hoy");
    modulosDe("luis|cirugia", true);
    expect(ultimoDeModulo("/hoy")).toBeNull();
  });

  it("sin saber de quién es, si faltó algo por leer o en el modo uno por uno, no se recuerda", () => {
    ver("/hoy");
    expect(ultimoDeModulo("/hoy")).toBeNull();
    modulosDe("ana|ortopedia", false);
    ver("/hoy");
    expect(ultimoDeModulo("/hoy")).toBeNull();
    modulosDe("ana|ortopedia", true);
    ver("/pendientes?vista=modo");
    expect(ultimoDeModulo("/pendientes?vista=modo")).toBeNull();
  });

  it("lo de antes de lo que uno guardó no se enseña; lo que relee el en vivo por otros, sí", () => {
    modulosDe("ana|ortopedia", true);
    ver("/hoy");
    vieneRefrescoAjeno();
    llegoRefresco();
    ver("/censo");
    expect(ultimoDeModulo("/hoy")).toBe("pantalla");
    llegoRefresco();
    ver("/censo", "censo ya guardado");
    expect(ultimoDeModulo("/hoy")).toBeNull();
    expect(ultimoDeModulo("/censo")).toBe("censo ya guardado");
    olvidarPorCambioPropio();
    expect(ultimoDeModulo("/censo")).toBeNull();
  });

  it("lo de hace más de 15 minutos no se enseña", () => {
    modulosDe("ana|ortopedia", true);
    ver("/hoy");
    vi.advanceTimersByTime(15 * 60_000);
    expect(ultimoDeModulo("/hoy")).toBe("pantalla");
    vi.advanceTimersByTime(1);
    expect(ultimoDeModulo("/hoy")).toBeNull();
  });

  it("no toca el almacenamiento del navegador", async () => {
    const { readFileSync } = await import("node:fs");
    for (const f of ["memoria-de-modulos.ts", "AlInstante.tsx", "pendientes-en-camino.ts"])
      expect(readFileSync(new URL(f, import.meta.url), "utf8")).not.toMatch(
        /localStorage|sessionStorage|indexedDB|caches\./,
      );
  });
});

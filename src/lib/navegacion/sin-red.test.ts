import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const AQUI = "https://argus.prueba/censo?paciente=1";
const RSC = { headers: { rsc: "1" } };
let hayRed = true;
let pedidas: string[] = [];
let reemplazos: string[] = [];
let ventana: EventTarget & { fetch: typeof fetch; location: URL; history: unknown };
let m: typeof import("./sin-red");
let quitar: () => void;
let releer: () => void;

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  hayRed = false;
  pedidas = [];
  reemplazos = [];
  const red = async (x: unknown) => {
    pedidas.push(String(x));
    if (!hayRed) throw new TypeError("Failed to fetch");
    return new Response("bien");
  };
  ventana = Object.assign(new EventTarget(), {
    fetch: red as typeof fetch,
    location: new URL(AQUI),
    history: { replaceState: (_: unknown, __: string, u: string) => reemplazos.push(u) },
  });
  vi.stubGlobal("window", ventana);
  vi.stubGlobal("fetch", red);
  m = await import("./sin-red");
  releer = vi.fn();
  quitar = m.cuidarLecturas(releer);
});
afterEach(() => {
  quitar();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("sin red no se sale de la pantalla", () => {
  it("releer la misma pantalla espera a la red y termina", async () => {
    let r: Response | null = null;
    void ventana.fetch(`${AQUI}&_rsc=abc`, RSC).then((x) => (r = x));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(r).toBeNull();
    expect(m.sinRed()).toBe(true);
    hayRed = true;
    ventana.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(0);
    expect(r).not.toBeNull();
    expect(m.sinRed()).toBe(false);
    expect(reemplazos).toEqual([]);
  });

  it("un corte a media respuesta no llega a Next: se pide otra al volver la red", async () => {
    quitar();
    let cortar: () => void = () => {};
    const respuesta = ventana.fetch;
    ventana.fetch = async (x, i) => {
      if (String(x) !== AQUI) return respuesta(x, i);
      return new Response(
        new ReadableStream({
          start(c) {
            c.enqueue(new TextEncoder().encode("media"));
            cortar = () => c.error(new TypeError("network error"));
          },
        }),
      );
    };
    quitar = m.cuidarLecturas(releer);
    const lector = (await ventana.fetch(AQUI, RSC)).body!.getReader();
    // Lo que va llegando no espera al resto.
    expect(new TextDecoder().decode((await lector.read()).value)).toBe("media");
    let sigue = true;
    void lector.read().finally(() => (sigue = false));
    cortar();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(sigue).toBe(true);
    expect(releer).not.toHaveBeenCalled();
    hayRed = true;
    await vi.advanceTimersByTimeAsync(5_000);
    expect(releer).toHaveBeenCalledOnce();
    expect(sigue).toBe(true);
  });

  it("ir a otra pantalla se cancela: no se abre sola al volver la red", async () => {
    const otra = "https://argus.prueba/quirofano?_rsc=abc";
    let contesto = false;
    void ventana.fetch(otra, RSC).finally(() => (contesto = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(reemplazos).toEqual([AQUI]);
    hayRed = true;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(contesto).toBe(false);
    expect(pedidas.filter((x) => x === otra)).toHaveLength(1);
    expect(m.sinRed()).toBe(false);
  });

  it("si la otra pantalla ya se puso con «Cargando…», se regresa a esta con su historial", async () => {
    const otra = "https://argus.prueba/quirofano";
    const escritos: unknown[] = [];
    ventana.history = {
      state: { arbol: "de aquí" },
      replaceState: (e: unknown, _: string, u: string) => {
        escritos.push([e, u]);
        ventana.location = new URL(u);
      },
    };
    const lectura = ventana.fetch(otra, RSC);
    ventana.location = new URL(otra);
    void lectura;
    await vi.advanceTimersByTimeAsync(0);
    expect(escritos).toEqual([
      [{ arbol: "de aquí" }, AQUI],
      [null, AQUI],
    ]);
  });

  it("guardados, precargas y lo que se cancela fallan como siempre", async () => {
    const falla = (init: RequestInit) => expect(ventana.fetch(AQUI, init)).rejects.toThrow();
    await falla({ method: "POST", headers: { rsc: "1", "next-action": "x" } });
    await falla({ headers: { rsc: "1", "next-router-prefetch": "1" } });
    await falla({});
    await falla({ ...RSC, signal: AbortSignal.abort() });
    expect(m.sinRed()).toBe(false);
  });
});

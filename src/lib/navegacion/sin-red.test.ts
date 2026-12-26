import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const AQUI = "https://argus.prueba/censo?paciente=1";
const RSC = { headers: { rsc: "1" } };
let hayRed = true;
let pedidas: string[] = [];
let reemplazos: string[] = [];
let ventana: EventTarget & { fetch: typeof fetch; location: URL; history: unknown };
let m: typeof import("./sin-red");
let quitar: () => void;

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
  quitar = m.cuidarLecturas();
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

  it("un corte a media respuesta tampoco llega a Next: se vuelve a leer", async () => {
    let cortar = true;
    quitar();
    ventana.fetch = async () =>
      new Response(
        new ReadableStream({
          start(c) {
            c.enqueue(new TextEncoder().encode("media"));
            if (cortar) c.error(new TypeError("network error"));
            else c.close();
            cortar = false;
          },
        }),
      );
    quitar = m.cuidarLecturas();
    hayRed = true;
    const r = await ventana.fetch(AQUI, RSC);
    expect(await r.text()).toBe("media");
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

  const con = (arbol: unknown) => ({
    headers: { rsc: "1", "next-router-state-tree": encodeURIComponent(JSON.stringify(arbol)) },
  });
  const entera = con(["", {}, null, "refetch", 18]);

  it("dos lecturas de la pantalla entera: solo termina la última", async () => {
    const llegaron: string[] = [];
    void ventana.fetch(AQUI, entera).then(() => llegaron.push("primera"));
    await vi.advanceTimersByTimeAsync(0);
    void ventana.fetch(AQUI, entera).then(() => llegaron.push("segunda"));
    hayRed = true;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(llegaron).toEqual(["segunda"]);
  });

  it("si la última pide solo la página, la entera también termina: trae el marco", async () => {
    const llegaron: string[] = [];
    void ventana.fetch(AQUI, entera).then(() => llegaron.push("entera"));
    const pagina = con(["", { children: ["__PAGE__", {}, null, "refetch", 1] }, null, null, 18]);
    void ventana.fetch(AQUI, pagina).then(() => llegaron.push("página"));
    hayRed = true;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(llegaron.sort()).toEqual(["entera", "página"]);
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

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Lo que contesta el servidor, a mano: cada petición queda en espera hasta que la prueba la suelta. */
interface Pedida {
  ruta: string;
  metodo: string;
  senal: AbortSignal | undefined;
  contestar: (cuerpo?: unknown) => Promise<void>;
}
let pedidas: Pedida[] = [];
const vuelta = () => vi.advanceTimersByTimeAsync(0);

let m: typeof import("./fila");
beforeEach(async () => {
  vi.useFakeTimers();
  pedidas = [];
  vi.stubGlobal("window", globalThis);
  const pedir = vi.fn(
    (entrada: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((bien, mal) => {
        const senal = init?.signal ?? undefined;
        senal?.addEventListener("abort", () => mal(senal.reason));
        pedidas.push({
          ruta: String(entrada),
          metodo: init?.method ?? "GET",
          senal,
          contestar: async (cuerpo = { valor: null }) => {
            bien(new Response(JSON.stringify(cuerpo), { status: 200 }));
            await vuelta();
          },
        });
      }),
  );
  vi.stubGlobal("fetch", pedir);
  vi.stubGlobal("AbortSignal", {
    timeout: (ms: number) => {
      const c = new AbortController();
      setTimeout(() => c.abort(new DOMException("tarde", "TimeoutError")), ms);
      return c.signal;
    },
  });
  vi.resetModules();
  m = await import("./fila");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** Lo que Next manda por una acción: su id en la cabecera. */
const ids = new Map<unknown, string>();
function accion(id: string) {
  const f = (...args: unknown[]): Promise<Response> =>
    window.fetch("/censo", {
      method: "POST",
      headers: { "next-action": id },
      body: JSON.stringify(args),
    });
  ids.set(f, id);
  return f;
}

/** Contesta después de que la acción ya salió, como en el navegador. */
const sabe = async (a: unknown) => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
  return ids.get(a) ?? null;
};

describe("alPasarUnGuardado", () => {
  it("avisa al salir y al terminar un guardado, y no con una lectura", async () => {
    m.ponerIdDeAccion(sabe);
    const aviso = vi.fn();
    const dejar = m.alPasarUnGuardado(aviso);
    void m.soloLeer(accion("leer")).catch(() => {});
    await vuelta();
    await pedidas[0].contestar();
    expect(aviso).not.toHaveBeenCalled();
    void accion("guardar")();
    await vuelta();
    expect(aviso).toHaveBeenCalledTimes(1);
    await pedidas[1].contestar();
    expect(aviso).toHaveBeenCalledTimes(2);
    dejar();
    void accion("guardar")();
    await vuelta();
    expect(aviso).toHaveBeenCalledTimes(2);
  });

  it("marcar como visto no avisa ni lleva tope; guardar de verdad sí avisa", async () => {
    m.ponerIdDeAccion(sabe);
    const aviso = vi.fn();
    const dejar = m.alPasarUnGuardado(aviso);
    void m.sinCambiarLoVisto(accion("marcar"), "id");
    await vuelta();
    expect(pedidas[0].senal).toBeUndefined();
    await pedidas[0].contestar();
    expect(aviso).not.toHaveBeenCalled();
    void accion("guardar")();
    await vuelta();
    await pedidas[1].contestar();
    expect(aviso).toHaveBeenCalledTimes(2);
    dejar();
  });
});

describe("el tope de las lecturas que se quedan en la fila", () => {
  it("corta la lectura a los 8 segundos, y también la segunda vez", async () => {
    m.ponerIdDeAccion(sabe);
    const leer = accion("leer");
    for (const vez of [0, 1]) {
      const r = m.soloLeer(leer, "id").catch((e: Error) => e.name);
      await vi.advanceTimersByTimeAsync(m.TOPE_LECTURA_MS - 1);
      expect(pedidas[vez].senal?.aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(await r).toBe("TimeoutError");
    }
  });

  it("un guardado nunca lleva tope, tampoco con lecturas en camino", async () => {
    m.ponerIdDeAccion(sabe);
    void m.soloLeer(accion("leer")).catch(() => {});
    void accion("guardar")("id");
    await vi.advanceTimersByTimeAsync(600_000);
    expect(pedidas.map((p) => p.senal === undefined)).toEqual([false, true]);
  });

  it("si no se puede saber qué acción es, va sin tope", async () => {
    void m.soloLeer(accion("leer"));
    await vuelta();
    expect(pedidas[0].senal).toBeUndefined();
  });

  it("la acción recibe solo sus argumentos", async () => {
    const vista = vi.fn(async (...a: string[]) => a.length);
    expect(await m.conTope(vista)("x", "y")).toBe(2);
    expect(vista).toHaveBeenCalledWith("x", "y");
  });
});

describe("lo que se lee aparte", () => {
  it("no es una acción y tiene tope", async () => {
    const r = m.leerAparte("versionDelPiso").catch((e: Error) => e.name);
    await vuelta();
    expect(pedidas[0]).toMatchObject({ ruta: "/api/lecturas/versionDelPiso", metodo: "GET" });
    await vi.advanceTimersByTimeAsync(m.TOPE_LECTURA_MS);
    expect(await r).toBe("TimeoutError");
  });

  it("espera a los guardados en camino: lo que lee ya los trae", async () => {
    m.vigilarFila();
    void accion("guardar")("x");
    const r = m.leerAparte("seriesDelPiso");
    await vuelta();
    expect(pedidas).toHaveLength(1);
    await pedidas[0].contestar();
    expect(pedidas[1].ruta).toBe("/api/lecturas/seriesDelPiso");
    await pedidas[1].contestar({ valor: ["s"] });
    expect(await r).toEqual(["s"]);
  });

  it("si un guardado terminó mientras leía, lee otra vez", async () => {
    const r = m.leerAparte("seriesDelPiso");
    await vuelta();
    void accion("guardar")("x");
    await pedidas[1].contestar();
    await pedidas[0].contestar({ valor: ["antes"] });
    await pedidas[2].contestar({ valor: ["despues"] });
    expect(await r).toEqual(["despues"]);
  });

  it("un guardado que sigue en camino no detiene lo que ya se leyó", async () => {
    const r = m.leerAparte("seriesDelPiso");
    await vuelta();
    void accion("guardar")("x");
    await pedidas[0].contestar({ valor: ["s"] });
    expect(await r).toEqual(["s"]);
  });

  it("con guardados sin parar, a la tercera se queda con lo que leyó", async () => {
    const r = m.leerAparte("seriesDelPiso");
    await vuelta();
    for (let i = 0; i < 3; i++) {
      const leyendo = pedidas.at(-1)!;
      void accion("guardar")(`${i}`);
      await pedidas.at(-1)!.contestar();
      await leyendo.contestar({ valor: [i] });
    }
    expect(await r).toEqual([2]);
    expect(pedidas).toHaveLength(6);
  });

  it("el canal en vivo no espera a nadie, y va por POST", async () => {
    m.vigilarFila();
    void accion("guardar")("x");
    void m.leerAparte("canalDelPiso");
    await vuelta();
    expect(pedidas[1]).toMatchObject({ ruta: "/api/lecturas/canalDelPiso", metodo: "POST" });
  });

  it("manda sus datos en la dirección", async () => {
    void m.leerAparte("versionDeQuirofano", { desde: "2026-12-28", hasta: "2027-01-03" });
    await vuelta();
    const d = new URL(pedidas[0].ruta, "http://x").searchParams.get("d");
    expect(JSON.parse(d!)).toEqual({ desde: "2026-12-28", hasta: "2027-01-03" });
  });
});

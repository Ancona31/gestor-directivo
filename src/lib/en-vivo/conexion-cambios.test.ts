import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** El canal de Supabase, de mentira: la prueba dice cómo le fue a cada suscripción. */
interface Canal {
  tema: string;
  privado: boolean;
  evento: string;
  oir: (m: { payload?: unknown }) => void;
  va: (s: string) => void;
}
const canales: Canal[] = [];
const quitados: string[] = [];
let clientes = 0;
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => {
    clientes += 1;
    return {
      realtime: { setAuth: async () => undefined, disconnect: () => undefined },
      removeChannel: async (c: Canal) => void quitados.push(c.tema),
      removeAllChannels: async () => [],
      channel: (tema: string, o: { config: { private: boolean } }) => {
        const c = { tema, privado: o.config.private } as Canal;
        canales.push(c);
        const canal = Object.assign(c, {
          on: (_: string, { event }: { event: string }, oir: Canal["oir"]) => {
            c.evento = event;
            c.oir = oir;
            return canal;
          },
          subscribe: (va: Canal["va"]) => {
            c.va = va;
            return canal;
          },
        });
        return canal;
      },
    };
  },
}));
vi.mock("@/lib/datos/entorno", () => ({
  entornoPublicoSupabase: () => ({ url: "http://x", clavePublica: "x" }),
}));

const { reabrirCambios, suscribirCambios, transporteDeCambios, transporteSupabase } =
  await import("./conexion");

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", { addEventListener: vi.fn(), removeEventListener: vi.fn() });
  canales.length = 0;
  quitados.length = 0;
  clientes = 0;
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const TEMAS = ["cambios:hospital:1", "cambios:persona:3", "cambios:servicio:2"];
const pedir = vi.fn(async () => ({
  topicos: TEMAS,
  token: "t",
  expira: Date.now() + 3_600_000,
}));
const AVISO = { tx: "5", por: null, completa: false, cambios: [{ clase: "guardia" }] };

async function abrir() {
  const avisos: unknown[] = [];
  const estados: boolean[] = [];
  const cerrar = transporteDeCambios(pedir).abrir({
    alAviso: (a) => avisos.push(a),
    alEstado: (v) => estados.push(v),
  });
  await vi.advanceTimersByTimeAsync(0);
  return { avisos, estados, cerrar };
}

describe("los canales del registro de cambios", () => {
  it("todos privados y por una sola conexión; hay canal cuando entraron todos", async () => {
    const { avisos, estados, cerrar } = await abrir();
    expect(clientes).toBe(1);
    expect(canales.map((c) => [c.tema, c.privado, c.evento])).toEqual(
      TEMAS.map((t) => [t, true, "cambios"]),
    );
    canales[0].va("SUBSCRIBED");
    canales[1].va("SUBSCRIBED");
    expect(estados).toEqual([]);
    canales[2].va("SUBSCRIBED");
    expect(estados).toEqual([true]);
    canales[1].oir({ payload: AVISO });
    expect(avisos).toEqual([
      { tx: "5", por: null, cambios: [{ clase: "guardia", sujeto: null, dia: null }] },
    ]);
    cerrar();
  });

  it("si uno se cae, no hay canal: los suelta todos y vuelve a empezar; lo viejo ya no cuenta", async () => {
    const { avisos, estados, cerrar } = await abrir();
    const viejos = [...canales];
    viejos.forEach((c) => c.va("SUBSCRIBED"));
    viejos[1].va("CHANNEL_ERROR");
    viejos[2].va("CLOSED");
    expect(estados).toEqual([true, false]);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(quitados).toEqual(TEMAS);
    expect(canales).toHaveLength(6);
    viejos[0].oir({ payload: AVISO });
    viejos[0].va("CLOSED");
    expect(avisos).toEqual([]);
    canales.slice(3).forEach((c) => c.va("SUBSCRIBED"));
    expect(estados).toEqual([true, false, true]);
    cerrar();
  });

  it("al pedirlos otra vez suelta los de antes y abre los que la base diga ahora", async () => {
    reabrirCambios();
    expect(canales).toEqual([]);
    const estados: boolean[] = [];
    const avisos: unknown[] = [];
    const quitar = suscribirCambios(
      { alAviso: (a) => avisos.push(a), alEstado: (v) => estados.push(v) },
      () => transporteDeCambios(pedir),
    );
    await vi.advanceTimersByTimeAsync(0);
    const viejos = [...canales];
    viejos.forEach((c) => c.va("SUBSCRIBED"));
    pedir.mockResolvedValueOnce({ topicos: ["cambios:persona:9"], token: "t", expira: Infinity });
    reabrirCambios();
    await vi.advanceTimersByTimeAsync(0);
    expect(estados).toEqual([true, false]);
    viejos[0].oir({ payload: AVISO });
    expect(avisos).toEqual([]);
    expect(canales.slice(3).map((c) => c.tema)).toEqual(["cambios:persona:9"]);
    canales[3].va("SUBSCRIBED");
    canales[3].oir({ payload: AVISO });
    expect(estados).toEqual([true, false, true]);
    expect(avisos).toHaveLength(1);
    // Ya sin acceso la base no da ninguno: no queda nada abierto.
    pedir.mockResolvedValueOnce(null as never);
    reabrirCambios();
    await vi.advanceTimersByTimeAsync(0);
    canales[3].oir({ payload: AVISO });
    expect(avisos).toHaveLength(1);
    expect(canales).toHaveLength(4);
    quitar();
    await vi.advanceTimersByTimeAsync(1_000);
  });

  it("los temas de hoy siguen igual: uno solo, con su evento", async () => {
    const cerrar = transporteSupabase(async () => ({
      topico: "en-vivo:1",
      token: "t",
      expira: Date.now() + 3_600_000,
    })).abrir({ alAviso: () => undefined, alEstado: () => undefined });
    await vi.advanceTimersByTimeAsync(0);
    expect(canales.map((c) => [c.tema, c.evento])).toEqual([["en-vivo:1", "cambio"]]);
    cerrar();
  });
});

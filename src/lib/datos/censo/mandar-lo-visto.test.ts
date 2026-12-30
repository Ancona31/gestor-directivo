/** Lo visto se limpia aquí, no en quien llama (1459): una pantalla u otro proceso lo mandan tal como lo tienen. */
import { describe, expect, it } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { capturarBateria } from "./baterias";
import {
  agregarPedido,
  capturarValoracion,
  decidirPendiente,
  valoracionNoApta,
  yaEnCondiciones,
} from "./operaciones";

const las = [
  [
    "valoración no apta",
    (c: ClienteSupabase, visto?: unknown) =>
      valoracionNoApta(c, "m", { motivo: "Anemia", siguiente: "revalora", pedidos: [], visto }),
  ],
  ["agregar", (c: ClienteSupabase, visto?: unknown) => agregarPedido(c, "m", [], visto)],
  [
    "ya está en condiciones",
    (c: ClienteSupabase, visto?: unknown) =>
      yaEnCondiciones(c, "e", undefined, undefined, null, visto),
  ],
  [
    "capturar una valoración",
    (c: ClienteSupabase, visto?: unknown) =>
      capturarValoracion(c, "e", { tipo: "vpo", resultado: "apto", visto }),
  ],
  [
    "cerrar un pendiente",
    (c: ClienteSupabase, visto?: unknown) => decidirPendiente(c, "p", "hecho", undefined, visto),
  ],
  [
    "capturar laboratorios",
    (c: ClienteSupabase, visto?: unknown) =>
      capturarBateria(
        c,
        "e",
        { tomadoEn: "2026-12-27T12:00:00Z", fijos: { hb: 9 }, otros: [], conHora: true },
        "k",
        null,
        visto,
      ),
  ],
] as const;

describe.each(las)("lo visto de «%s»", (_, guardar) => {
  const mandado = async (visto?: unknown) => {
    let args: Record<string, unknown> = {};
    const rpc = async (_f: string, a: Record<string, unknown>) => {
      args = a;
      return { data: {}, error: null };
    };
    await guardar({ schema: () => ({ rpc }) } as unknown as ClienteSupabase, visto);
    return args;
  };
  it("va con la forma que conoce la base, sin nada de más", async () => {
    const { p_visto } = await mandado({
      pendientes: ["a", 3],
      valoracion: { id: "v", motivo: "Tos" },
      hoy: null,
      otra: 1,
    });
    expect(p_visto).toEqual({ pendientes: ["a"], valoracion: { id: "v" }, hoy: null });
  });
  it("«no había respuesta» también se manda", async () => {
    expect((await mandado({ vpo: null })).p_visto).toEqual({ vpo: null });
  });
  it("sin él, o si no se entiende, no se manda", async () => {
    for (const x of [undefined, null, {}, "x", { otra: 1 }])
      expect(await mandado(x)).not.toHaveProperty("p_visto");
  });
});

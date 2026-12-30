/** Lo visto se limpia aquí, no en quien llama (1459): una pantalla u otro proceso lo mandan tal como lo tienen. */
import { describe, expect, it } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { agregarPedido, valoracionNoApta, yaEnCondiciones } from "./operaciones";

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
  it("sin él, o si no se entiende, no se manda", async () => {
    for (const x of [undefined, null, {}, "x", { otra: 1 }])
      expect(await mandado(x)).not.toHaveProperty("p_visto");
  });
});

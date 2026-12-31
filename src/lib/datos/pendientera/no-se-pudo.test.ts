import { describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { decirNoSePudo, decirNoSePudoPrioritario } from "./no-se-pudo";

type Error = { code: string; message: string };
/** Un cliente de mentira: lo que contesta la función y lo que hay en cada tabla. */
function cliente(error: Error | null, tablas: Record<string, unknown[]>) {
  const rpc = vi.fn(async () => ({ data: null, error }));
  const filtros: unknown[][] = [];
  const from = (tabla: string) => {
    const q: Record<string, unknown> = {
      then: (f: (x: unknown) => unknown) => f({ data: tablas[tabla] ?? [], error: null }),
    };
    for (const m of ["select", "eq", "in", "is", "gt", "limit"])
      q[m] = (...a: unknown[]) => {
        filtros.push([tabla, m, ...a]);
        return q;
      };
    return q;
  };
  return { rpc, filtros, c: { schema: () => ({ rpc }), from } as unknown as ClienteSupabase };
}
const CERRADO = { code: "P0002", message: "Ese pendiente ya no está abierto" };
const comun = {
  pendientes: ["a", "b"],
  motivo: "sin_material" as const,
  nota: null,
  clave: "k",
};
const prioritario = { prioridadId: "r", motivo: "falta_material" as const, nota: null };

describe("«No se pudo» de un pendiente", () => {
  it("ya se cerró, pero la primera vez sí había entrado: guardado", async () => {
    const { c } = cliente(CERRADO, { pendiente_aplazamientos: [{ id: "x" }] });
    expect(await decirNoSePudo(c, comun)).toEqual({ guardado: true });
  });
  it("no entró: dice cuáles siguen abiertos", async () => {
    const { c } = cliente(CERRADO, { pendientes: [{ id: "b" }] });
    expect(await decirNoSePudo(c, comun)).toMatchObject({
      guardado: false,
      error: { codigo: "no_encontrado" },
      abiertos: ["b"],
    });
  });
});

describe("«No se pudo» de un prioritario", () => {
  it("al reintentar, si esta persona ya lo dijo, no lo manda otra vez", async () => {
    const { c, rpc, filtros } = cliente(null, { prioridad_no_se_pudo: [{ id: "x" }] });
    const a = { ...prioritario, desde: "2026-12-30T10:00:00Z" };
    expect(await decirNoSePudoPrioritario(c, "yo", a)).toEqual({ guardado: true });
    expect(rpc).not.toHaveBeenCalled();
    expect(filtros).toContainEqual(["prioridad_no_se_pudo", "eq", "persona_id", "yo"]);
    expect(filtros).toContainEqual(["prioridad_no_se_pudo", "gt", "registrado_en", a.desde]);
  });
  it("la primera vez lo manda sin mirar antes", async () => {
    const { c, rpc } = cliente(null, { prioridad_no_se_pudo: [{ id: "de otro día" }] });
    expect(await decirNoSePudoPrioritario(c, "yo", { ...prioritario, desde: null })).toEqual({
      guardado: true,
    });
    expect(rpc).toHaveBeenCalledTimes(1);
  });
  it("si el jefe ya quitó la prioridad, no se puede reintentar", async () => {
    const { c } = cliente({ code: "P0001", message: "El jefe ya quitó la prioridad" }, {});
    expect(await decirNoSePudoPrioritario(c, "yo", { ...prioritario, desde: null })).toMatchObject({
      guardado: false,
      abiertos: [],
    });
  });
});

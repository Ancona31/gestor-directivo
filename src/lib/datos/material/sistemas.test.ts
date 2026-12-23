import { describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "./comun";
import { guardarComoSistema, guardarSistema } from "./sistemas";

/** Cliente de mentira: anota lo que se le pide a la base y contesta lo que se le diga. */
function clienteDe(respuestas: Record<string, { data?: unknown; error?: unknown }>) {
  const rpc = vi.fn(async (nombre: string) => ({
    data: null,
    error: null,
    ...respuestas[nombre],
  }));
  return { cliente: { schema: () => ({ rpc }) } as unknown as ClienteSupabase, rpc };
}
const ID = "11111111-1111-4111-8111-111111111111";
const nuevo = {
  nombre: " Obenque  de olécranon ",
  region: "codo y olécranon",
  renglones: [
    { clave: "060.046.1263", medida: "2.0 mm" },
    { clave: "060.046.1263", medida: "1.6 mm", opcional: true },
    { juegoId: ID },
  ],
};

describe("guardar como sistema (atajo del panel de pedir)", () => {
  it("manda lo del pedido como sistema nuevo y devuelve cómo quedó", async () => {
    const { cliente, rpc } = clienteDe({
      fn_guardar_sistema_material: { data: ID },
      sistema_material: { data: [{ id: ID, nombre: "Obenque de olécranon", origen: "propio" }] },
    });
    const r = await guardarComoSistema(cliente, nuevo);
    expect(r.refrescar).toBe(true);
    expect(r.resultado).toMatchObject({ ok: true, valor: { id: ID, origen: "propio" } });
    expect(rpc).toHaveBeenNthCalledWith(1, "fn_guardar_sistema_material", {
      p_id: null,
      p_nombre: "Obenque de olécranon",
      p_region: "codo y olécranon",
      p_para: null,
      p_renglones: [
        { tipo: "pieza", clave: "060.046.1263", medida: "2.0 mm", opcional: false, nota: null },
        { tipo: "pieza", clave: "060.046.1263", medida: "1.6 mm", opcional: true, nota: null },
        { tipo: "juego", juego_id: ID, opcional: false, nota: null },
      ],
      p_cie9_prefijos: [],
      p_version: 0,
    });
  });

  it("a un médico o residente lo rechaza la base; aquí solo se dice en llano", async () => {
    const { cliente } = clienteDe({ fn_guardar_sistema_material: { error: { code: "42501" } } });
    const r = await guardarComoSistema(cliente, nuevo);
    expect(r).toMatchObject({ refrescar: false, resultado: { ok: false } });
    expect(r.resultado.ok ? "" : r.resultado.error).toMatch(/jefe del servicio o su suplente/);
  });
});

describe("guardar un sistema", () => {
  const cambio = { nombre: "DHS", region: "cadera", para: "", cie9Prefijos: [], renglones: [] };

  it("no molesta a la base con lo que ya se sabe inválido", async () => {
    const { cliente, rpc } = clienteDe({});
    expect((await guardarSistema(cliente, null, cambio, 0)).resultado.ok).toBe(false);
    expect((await guardarSistema(cliente, "no-es-id", cambio, 0)).resultado.ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("un choque de versión además recarga lo vigente", async () => {
    const { cliente } = clienteDe({ fn_guardar_sistema_material: { error: { code: "40001" } } });
    const r = await guardarSistema(
      cliente,
      ID,
      { ...cambio, renglones: [{ tipo: "pieza", clave: "060.725.6609", opcional: false }] },
      1,
    );
    expect(r).toMatchObject({ refrescar: true, resultado: { ok: false } });
  });
});

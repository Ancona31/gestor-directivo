import { describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "./comun";
import { congelar } from "@/lib/dominio/guardado";
import { guardarClave, marcarEquivalencia } from "./claves";
import { guardarComoSistema, guardarJuego, guardarSistema } from "./sistemas";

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
  const visto = { nombre: "DHS", region: "cadera", para: null, cie9: [], renglones: [] };
  const guardado = { visto: congelar(visto), clave: "33333333-3333-4333-8333-333333333333" };
  const cambio = { nombre: "DHS", region: "cadera", para: "", cie9Prefijos: [], renglones: [] };

  it("no molesta a la base con lo que ya se sabe inválido", async () => {
    const { cliente, rpc } = clienteDe({});
    expect((await guardarSistema(cliente, null, cambio, 0)).resultado.ok).toBe(false);
    expect((await guardarSistema(cliente, "no-es-id", cambio, 0)).resultado.ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("manda lo visto y la clave; al crear, solo la clave; sin lo visto no se guarda uno que ya existe", async () => {
    const { cliente, rpc } = clienteDe({ fn_guardar_sistema_material: { data: ID } });
    const c = { ...cambio, renglones: [{ tipo: "pieza", clave: "060.725.6609", opcional: false }] };
    expect((await guardarSistema(cliente, ID, c, 1)).resultado.ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
    await guardarSistema(cliente, ID, c, 1, guardado);
    await guardarSistema(cliente, null, c, 0, { ...guardado, visto: null });
    const mandado = rpc.mock.calls
      .filter((x) => x[0] === "fn_guardar_sistema_material")
      .map((x) => (x as unknown[])[1]);
    expect(mandado[0]).toMatchObject({ p_id: ID, p_visto: visto, p_clave: guardado.clave });
    expect(mandado[1]).toMatchObject({ p_id: null, p_clave: guardado.clave });
    expect(mandado[1]).not.toHaveProperty("p_visto");
  });

  it("el juego y la clave del catálogo, igual", async () => {
    const { cliente, rpc } = clienteDe({});
    const juego = { visto: congelar({ nombre: "J 3.5", claves: [] }), clave: guardado.clave };
    await guardarJuego(cliente, ID, "J 3.5", ["060.725.6609"], 1, juego);
    const deClave = congelar({ nombre_corto: null, otros_nombres: null, oculta: false });
    const cambioClave = { nombreCorto: "Placa", otrosNombres: null, oculta: false };
    await guardarClave(cliente, "060.725.6609", cambioClave, 0, {
      visto: deClave,
      clave: guardado.clave,
    });
    await marcarEquivalencia(cliente, "060.725.6609", "060.899.0305", "misma", {
      visto: congelar({ veredicto: null }),
      clave: guardado.clave,
    });
    const de = (n: string) => (rpc.mock.calls.find((x) => x[0] === n) as unknown[])[1];
    expect(de("fn_guardar_juego_material")).toMatchObject({ p_visto: juego.visto });
    expect(de("fn_editar_clave_material")).toMatchObject({
      p_visto: deClave,
      p_guardado: guardado.clave,
    });
    expect(de("fn_marcar_equivalencia")).toMatchObject({ p_visto: { veredicto: null } });
  });

  it("un choque de versión además recarga lo vigente", async () => {
    const { cliente } = clienteDe({ fn_guardar_sistema_material: { error: { code: "PT409" } } });
    const r = await guardarSistema(
      cliente,
      ID,
      { ...cambio, renglones: [{ tipo: "pieza", clave: "060.725.6609", opcional: false }] },
      1,
      guardado,
    );
    expect(r).toMatchObject({ refrescar: true, resultado: { ok: false } });
  });
});

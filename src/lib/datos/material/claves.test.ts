import { describe, expect, it, vi } from "vitest";
import { congelar } from "@/lib/dominio/guardado";
import { guardarClave, marcarEquivalencia } from "./claves";
import type { ClienteSupabase } from "./comun";

const K = "060.899.0370";
const OTRA = "060.899.0305";
const CLAVE = "33333333-3333-4333-8333-333333333333";

/** La base contesta lo del guardado y luego la ficha; se cuentan los viajes. */
function clienteDe(respuestas: Record<string, unknown>) {
  const rpc = vi.fn(async (nombre: string, args?: unknown) => ({
    data: respuestas[nombre] ?? null,
    error: null,
    args,
  }));
  return { cliente: { schema: () => ({ rpc }) } as unknown as ClienteSupabase, rpc };
}
const ficha = [{ clave: K, nombre_corto: "Nombre C", nombre_propio: true, version: 9 }];
const visto = congelar({ nombre_corto: null, otros_nombres: null, oculta: false });
const cambio = { nombreCorto: "Nombre C", otrosNombres: null, oculta: false };

describe("«Deshacer» regresa a lo que ese guardado reemplazó", () => {
  it("Ana abrió con el de fábrica, Beto puso B y ella C encima: regresa a B, sin otro viaje", async () => {
    const { cliente, rpc } = clienteDe({
      fn_editar_clave_material: {
        version: 4,
        antes: { nombre_corto: "Nombre B", otros_nombres: ["uno", "dos"], oculta: false },
        dejo: { nombre_corto: "Nombre C", otros_nombres: ["uno", "dos"], oculta: false },
      },
      clave_material: ficha,
    });
    const r = await guardarClave(cliente, K, cambio, 3, { visto, clave: CLAVE });
    expect(rpc).toHaveBeenCalledTimes(2);
    if (!r.resultado.ok) throw new Error("no guardó");
    const { reemplazo } = r.resultado.valor;
    // La versión y lo visto son los de ese guardado, no los de la ficha: si alguien cambió después, choca.
    expect(reemplazo).toEqual({
      version: 4,
      antes: { nombreCorto: "Nombre B", otrosNombres: ["uno", "dos"], oculta: false },
      dejo: {
        nombre_corto: "Nombre C",
        otros_nombres: ["uno", "dos"],
        oculta: false,
        deshacer: true,
      },
    });
    await guardarClave(cliente, K, reemplazo!.antes, reemplazo!.version, {
      visto: congelar(reemplazo!.dejo),
      clave: CLAVE,
    });
    expect(rpc.mock.calls[2]).toEqual([
      "fn_editar_clave_material",
      expect.objectContaining({
        p_nombre_corto: "Nombre B",
        p_otros_nombres: ["uno", "dos"],
        p_version: 4,
        p_visto: reemplazo!.dejo,
      }),
    ]);
  });

  it("ya estaba igual: no hay a qué regresar", async () => {
    const { cliente } = clienteDe({
      fn_editar_clave_material: { version: 4 },
      fn_marcar_equivalencia: {},
      clave_material: ficha,
    });
    const a = await guardarClave(cliente, K, cambio, 4, { visto, clave: CLAVE });
    const b = await marcarEquivalencia(cliente, K, OTRA, "misma", {
      visto: congelar({ veredicto: null }),
      clave: CLAVE,
    });
    expect(a.resultado).toMatchObject({ ok: true, valor: { reemplazo: null } });
    expect(b.resultado).toMatchObject({ ok: true, valor: { reemplazo: null } });
  });

  it.each([null, "distinta"] as const)("equivalencia: antes %s", async (antes) => {
    const { cliente, rpc } = clienteDe({
      fn_marcar_equivalencia: { antes },
      clave_material: ficha,
    });
    const r = await marcarEquivalencia(cliente, K, OTRA, "misma", {
      visto: congelar({ veredicto: antes }),
      clave: CLAVE,
    });
    expect(r.resultado).toMatchObject({ ok: true, valor: { reemplazo: { antes } } });
    await marcarEquivalencia(cliente, K, OTRA, antes, {
      visto: congelar({ veredicto: "misma" }),
      clave: CLAVE,
    });
    expect(rpc.mock.calls[2][1]).toMatchObject({ p_veredicto: antes });
  });
});

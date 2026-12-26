import { describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { congelar } from "@/lib/dominio/guardado";
import { revisarCompromiso } from "./operaciones";
import { anularCompromiso, leerJuntaPasada, servicioOtro } from "./junta";

/** La capa de datos de la junta (P3) con un cliente falso: forma, nombres de la base y errores. */

const ID = "11111111-1111-4111-8111-111111111111";

function clienteFalso(respuesta: {
  data?: unknown;
  error?: { code?: string; message?: string; hint?: string; details?: string };
}) {
  const rpc = vi.fn(async () => ({ data: respuesta.data ?? null, error: respuesta.error ?? null }));
  const cliente = { schema: () => ({ rpc }) } as unknown as ClienteSupabase;
  return { cliente, rpc };
}

describe("junta de la mesa", () => {
  it("«Otro» servicio: limpia el nombre y no llama a la base si es muy corto", async () => {
    const corto = clienteFalso({});
    expect((await servicioOtro(corto.cliente, { nombre: " X " })).ok).toBe(false);
    expect(corto.rpc).not.toHaveBeenCalled();
    const { cliente, rpc } = clienteFalso({
      data: { id: ID, nombre: "Nutrición clínica", nuevo: true },
    });
    const r = await servicioOtro(cliente, { nombre: "  Nutrición   clínica " });
    expect(rpc).toHaveBeenCalledWith("fn_mesa_servicio_otro", { p_nombre: "Nutrición clínica" });
    expect(r).toEqual({ ok: true, avisos: [], id: ID, nombre: "Nutrición clínica", nuevo: true });
  });

  it("«Otro» servicio: el permiso de la base llega en llano", async () => {
    const { cliente } = clienteFalso({ error: { code: "42501", message: "Solo el moderador" } });
    expect(await servicioOtro(cliente, { nombre: "Psicología" })).toMatchObject({
      ok: false,
      codigo: "sin_permiso",
    });
  });

  it("junta pasada: vacía si la sesión no la puede leer o el id no es válido", async () => {
    const { cliente, rpc } = clienteFalso({ error: { code: "42501", message: "no" } });
    expect(await leerJuntaPasada(cliente)).toEqual({ cicloId: null, anterior: null, fuera: [] });
    expect(rpc).toHaveBeenCalledWith("mesa_junta_pasada", {});
    const otro = clienteFalso({});
    expect((await leerJuntaPasada(otro.cliente, { cicloId: "x" })).fuera).toEqual([]);
    expect(otro.rpc).not.toHaveBeenCalled();
    const bien = clienteFalso({
      data: {
        cicloId: ID,
        anterior: { id: ID, desde: "a", hasta: "b", cerradaEn: "c" },
        fuera: [],
      },
    });
    expect((await leerJuntaPasada(bien.cliente, { cicloId: ID })).anterior?.id).toBe(ID);
    expect(bien.rpc).toHaveBeenCalledWith("mesa_junta_pasada", { p_ciclo: ID });
  });

  it("revisar y anular: mandan lo visto y la clave, y el choque llega entero", async () => {
    const visto = congelar({ estado: "pendiente" as const });
    const { cliente, rpc } = clienteFalso({
      error: {
        code: "PT409",
        message: "Alguien lo cambió",
        hint: "dato_cambio",
        details: JSON.stringify({ datos: [{ dato: "estado", ahora: "cumplido" }] }),
      },
    });
    const r = await revisarCompromiso(cliente, { id: ID, estado: "no_cumplido", visto, clave: ID });
    expect(rpc).toHaveBeenCalledWith("fn_revisar_compromiso", {
      p_compromiso: ID,
      p_estado: "no_cumplido",
      p_version: undefined,
      p_visto: visto,
      p_clave: ID,
    });
    expect(!r.ok && r.choque).toMatchObject({ datos: [{ dato: "estado", ahora: "cumplido" }] });
    const mala = clienteFalso({});
    expect(
      (await revisarCompromiso(mala.cliente, { id: ID, estado: "cumplido", clave: "x" })).ok,
    ).toBe(false);
    expect((await anularCompromiso(mala.cliente, { id: ID, clave: "x" })).ok).toBe(false);
    expect(mala.rpc).not.toHaveBeenCalled();
  });

  it("anular: valida el id y pasa la versión", async () => {
    const { cliente, rpc } = clienteFalso({});
    expect((await anularCompromiso(cliente, { id: "x" })).ok).toBe(false);
    expect((await anularCompromiso(cliente, { id: ID, version: 3 })).ok).toBe(true);
    expect(rpc).toHaveBeenCalledWith("fn_anular_compromiso", { p_compromiso: ID, p_version: 3 });
  });
});

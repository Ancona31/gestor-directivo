import { describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerColaMesa, leerMesaSemana } from "./lecturas";
import {
  apartar,
  autorizar,
  estadoLugarDe,
  guardarRequisitos,
  liberar,
  mover,
} from "./operaciones";

/** La capa de datos de la mesa con un cliente falso: forma, nombres de la base y errores. */

const ID = "11111111-1111-4111-8111-111111111111";
const SALA = "22222222-2222-4222-8222-222222222222";
const LUGAR = { salaId: SALA, fecha: "2026-12-28", turno: "matutino" as const, espacio: 2 };

function clienteFalso(respuesta: {
  data?: unknown;
  error?: { code?: string; message?: string; hint?: string };
}) {
  const rpc = vi.fn(async () => ({ data: respuesta.data ?? null, error: respuesta.error ?? null }));
  const cliente = { schema: () => ({ rpc }) } as unknown as ClienteSupabase;
  return { cliente, rpc };
}

describe("operaciones de la mesa", () => {
  it("no llama a la base si la forma no es válida", async () => {
    const { cliente, rpc } = clienteFalso({});
    expect((await apartar(cliente, { ref: { tipo: "pendiente", id: "x" }, lugar: LUGAR })).ok).toBe(
      false,
    );
    expect(
      (
        await apartar(cliente, {
          ref: { tipo: "pendiente", id: ID },
          lugar: { ...LUGAR, espacio: 0 },
        })
      ).ok,
    ).toBe(false);
    expect(
      (await apartar(cliente, { ref: { tipo: "pendiente", id: ID }, lugar: LUGAR, duracionMin: 5 }))
        .ok,
    ).toBe(false);
    expect((await mover(cliente, { programacionId: ID, version: 0, lugar: LUGAR })).ok).toBe(false);
    expect(
      (
        await guardarRequisitos(cliente, {
          ref: { tipo: "pendiente", id: ID },
          datos: { donadores: 3 as 2 },
        })
      ).ok,
    ).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("aparta con los nombres de la base; turno completo va en el espacio 1", async () => {
    const { cliente, rpc } = clienteFalso({
      data: {
        programacion_id: ID,
        version: 1,
        estado: "propuesta",
        origen: "junta",
        aceptacion: "pendiente",
        avisos: [],
      },
    });
    const r = await apartar(cliente, {
      ref: { tipo: "pendiente", id: ID },
      lugar: { ...LUGAR, espacio: null, completo: true },
      duracionMin: 300,
    });
    expect(r.ok).toBe(true);
    expect(rpc).toHaveBeenCalledWith("fn_mesa_apartar", {
      p_ref_tipo: "pendiente",
      p_ref_id: ID,
      p_sala: SALA,
      p_fecha: "2026-12-28",
      p_turno: "matutino",
      p_espacio: 1,
      p_completo: true,
      p_duracion_min: 300,
      p_forzar: false,
      p_clave: undefined,
    });
    if (r.ok) expect(estadoLugarDe(r.colocada)).toBe("propuesto");
  });

  it("la donación se guarda como donadores (0 · 1 · 2)", async () => {
    const { cliente, rpc } = clienteFalso({ data: { version: 2 } });
    const r = await guardarRequisitos(cliente, {
      ref: { tipo: "pendiente", id: ID },
      datos: { donadores: 1 },
    });
    expect(r).toEqual({ ok: true, avisos: [], version: 2 });
    expect(rpc).toHaveBeenCalledWith("fn_mesa_requisitos", {
      p_ref_tipo: "pendiente",
      p_ref_id: ID,
      p_datos: { donadores: 1 },
      p_version: undefined,
    });
  });

  it("traduce las pistas de la base: ocupado, no cabe, confirmar forzar", async () => {
    const ocupado = clienteFalso({
      error: { code: "P0001", message: "Ese espacio se acaba de ocupar", hint: "ocupado" },
    });
    expect(
      await apartar(ocupado.cliente, { ref: { tipo: "pendiente", id: ID }, lugar: LUGAR }),
    ).toMatchObject({
      ok: false,
      codigo: "ocupado",
      mensaje: "Ese espacio se acaba de ocupar.",
    });
    const noCabe = clienteFalso({
      error: { code: "P0001", message: "No cabe: terminaría a las 13:59", hint: "no_cabe" },
    });
    expect(
      await mover(noCabe.cliente, { programacionId: ID, version: 3, lugar: LUGAR }),
    ).toMatchObject({
      codigo: "no_cabe",
    });
    const forzar = clienteFalso({
      error: { code: "P0001", message: "Terminaría a las 13:59", hint: "confirmar_forzar" },
    });
    expect(
      await mover(forzar.cliente, { programacionId: ID, version: 3, lugar: LUGAR }),
    ).toMatchObject({
      codigo: "confirmar_forzar",
    });
    const permiso = clienteFalso({
      error: { code: "42501", message: "Solo el moderador autoriza" },
    });
    expect(await autorizar(permiso.cliente, { solicitudId: ID, autorizar: true })).toMatchObject({
      codigo: "sin_permiso",
    });
    const vieja = clienteFalso({ error: { code: "PT409", message: "x" } });
    expect(await liberar(vieja.cliente, { programacionId: ID, version: 1 })).toMatchObject({
      codigo: "conflicto",
    });
  });

  it("las lecturas devuelven null o vacío si la base falla", async () => {
    const malo = clienteFalso({ error: { code: "42501", message: "no" } });
    expect(await leerMesaSemana(malo.cliente, { lunes: "2026-12-28" })).toBeNull();
    expect(await leerColaMesa(malo.cliente)).toEqual([]);
    const bueno = clienteFalso({ data: { turnos: [], lunes: "2026-12-28" } });
    expect(await leerMesaSemana(bueno.cliente, { lunes: "2026-12-28" })).toMatchObject({
      lunes: "2026-12-28",
    });
    expect(await leerMesaSemana(bueno.cliente, { lunes: "ayer" })).toBeNull();
  });
});

import { describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { guardarJunta, moverJunta, quitarJunta } from "./colegiada-operaciones";

/** Casos de uso del ciclo de la colegiada con un cliente falso: validación previa y errores. */

const ID = "11111111-1111-4111-8111-111111111111";

function clienteFalso(respuesta: { data?: unknown; error?: { code?: string; message?: string } }) {
  const rpc = vi.fn(async () => ({ data: respuesta.data ?? null, error: respuesta.error ?? null }));
  const cliente = { schema: () => ({ rpc }) } as unknown as ClienteSupabase;
  return { cliente, rpc };
}

describe("casos de uso de la colegiada", () => {
  it("no llama a la base si la forma no es válida", async () => {
    const { cliente, rpc } = clienteFalso({ data: ID });
    const malo = { ok: false, error: "Revisa los datos.", codigo: "datos" };
    expect(await guardarJunta(cliente, "no-es-id", {})).toEqual(malo);
    expect(await guardarJunta(cliente, null, { dia: 9 })).toEqual(malo);
    expect(await moverJunta(cliente, ID, "ayer")).toEqual(malo);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("guarda la junta con los nombres de la base y solo una versión válida", async () => {
    const { cliente, rpc } = clienteFalso({ data: ID });
    const r = await guardarJunta(cliente, ID, { dia: 3, hora: "08:30", limiteHora: "12:00" }, 0);
    expect(r).toEqual({ ok: true, id: ID });
    expect(rpc).toHaveBeenCalledWith("fn_guardar_junta", {
      p_junta: ID,
      p_datos: { dia: 3, hora: "08:30", limite_hora: "12:00" },
      p_version: undefined,
    });
  });

  it("traduce los errores de la base", async () => {
    const permiso = clienteFalso({ error: { code: "42501", message: "permiso denegado" } });
    expect(await quitarJunta(permiso.cliente, ID, 2)).toEqual({
      ok: false,
      error: "Solo el moderador de la colegiada.",
      codigo: "sin_permiso",
    });
    expect(permiso.rpc).toHaveBeenCalledWith("fn_quitar_junta", { p_junta: ID, p_version: 2 });

    const regla = clienteFalso({ error: { code: "P0001", message: "La junta ya empezó" } });
    expect(await quitarJunta(regla.cliente, ID)).toEqual({
      ok: false,
      error: "La junta ya empezó.",
      codigo: "regla",
    });
  });
});

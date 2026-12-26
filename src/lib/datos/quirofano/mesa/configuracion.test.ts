import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { congelar } from "@/lib/dominio/guardado";
import { agregarSala, quitarSala, renombrarSala, restaurarSala } from "./configuracion";
import { guardarReglas } from "./operaciones";

const rpc = vi.fn();
const cliente = { schema: () => ({ rpc }) } as unknown as ClienteSupabase;
const ID = "00000000-0000-0000-0000-000000000001";

beforeEach(() => rpc.mockReset());

describe("Salas y horario (S5): salas y reglas sin Next", () => {
  it("validan la forma antes de ir a la base", async () => {
    expect((await renombrarSala(cliente, { salaId: ID, nombre: "  " })).ok).toBe(false);
    expect((await renombrarSala(cliente, { salaId: ID, nombre: "x".repeat(41) })).ok).toBe(false);
    expect((await quitarSala(cliente, { salaId: "no-es-id" })).ok).toBe(false);
    expect((await restaurarSala(cliente, { salaId: "no-es-id" })).ok).toBe(false);
    expect(
      (
        await guardarReglas(cliente, {
          espaciosPorTurno: 2,
          extraSiSobranMin: 180,
          tiempoSalaMin: 20,
        })
      ).ok,
    ).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("agregar, renombrar, quitar y deshacer llaman a su función con lo justo", async () => {
    rpc.mockResolvedValue({ data: ID, error: null });
    expect(await agregarSala(cliente)).toEqual({ ok: true, avisos: [], salaId: ID });
    expect(rpc).toHaveBeenLastCalledWith("fn_guardar_sala", {
      p_sala: null,
      p_datos: {},
      p_version: null,
      p_clave: undefined,
    });
    rpc.mockResolvedValueOnce({ data: { antes: "Sala 1", cambio: true }, error: null });
    expect(
      await renombrarSala(cliente, {
        salaId: ID,
        nombre: " Sala Híbrida ",
        visto: congelar({ nombre: "Sala 1" }),
        clave: ID,
      }),
    ).toEqual({ ok: true, avisos: [], antes: "Sala 1", cambio: true });
    expect(rpc).toHaveBeenLastCalledWith("fn_sala_renombrar", {
      p_sala: ID,
      p_nombre: "Sala Híbrida",
      p_visto: { nombre: "Sala 1" },
      p_clave: ID,
    });
    await quitarSala(cliente, { salaId: ID });
    expect(rpc).toHaveBeenLastCalledWith("fn_quitar_sala", { p_sala: ID });
    await restaurarSala(cliente, { salaId: ID });
    expect(rpc).toHaveBeenLastCalledWith("fn_ms_restaurar_sala", { p_sala: ID });
    await guardarReglas(cliente, { espaciosPorTurno: 2, extraSiSobranMin: 180, tiempoSalaMin: 90 });
    expect(rpc).toHaveBeenLastCalledWith("fn_mesa_guardar_reglas", {
      p_espacios: 2,
      p_extra_min: 180,
      p_version: undefined,
      p_tiempo_sala: 90,
      p_visto: undefined,
      p_clave: undefined,
    });
    expect(await agregarSala(cliente, { clave: "no-es-id" })).toMatchObject({ ok: false });
  });

  it("quitar una sala con cirugías por venir dice el motivo de la base", async () => {
    rpc.mockResolvedValueOnce({
      data: null,
      error: {
        code: "P0001",
        message: "La Sala 1 tiene 1 cirugía programada; muévela o cancélala primero.",
      },
    });
    expect(await quitarSala(cliente, { salaId: ID })).toMatchObject({
      ok: false,
      codigo: "regla",
      mensaje: "La Sala 1 tiene 1 cirugía programada; muévela o cancélala primero.",
    });
    rpc.mockResolvedValueOnce({
      data: null,
      error: {
        code: "23505",
        message: "Ya hay otra sala que se llama «Sala 2»; cámbiale el nombre antes",
      },
    });
    expect(await restaurarSala(cliente, { salaId: ID })).toMatchObject({
      ok: false,
      mensaje: "Ya hay otra sala que se llama «Sala 2»; cámbiale el nombre antes.",
    });
  });
});

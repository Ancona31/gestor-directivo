import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { guardarSala, guardarSemanaTipo, quitarSala } from "./configuracion-operaciones";
import { agregarFestivo } from "./festivos-operaciones";
import { publicarDia } from "./publicacion-operaciones";

const rpc = vi.fn();
const cliente = { schema: () => ({ rpc }) } as unknown as ClienteSupabase;
const ID = "00000000-0000-0000-0000-000000000001";

beforeEach(() => rpc.mockReset());

describe("casos de uso de configuración, festivos y publicación (sin Next)", () => {
  it("validan la forma antes de ir a la base", async () => {
    expect(await quitarSala(cliente, "no-es-id")).toEqual({
      ok: false,
      error: "Revisa los datos.",
      codigo: "datos",
    });
    expect((await guardarSala(cliente, null, { fija: "x" }, null)).ok).toBe(false);
    // Cerrar un turno es de Colegiada (1187): la semana tipo no manda «sin turno».
    expect(
      (
        await guardarSemanaTipo(
          cliente,
          ID,
          [{ dia: 1, turno: "matutino", asignacion: "sin_turno", servicioHospitalId: null }],
          null,
        )
      ).ok,
    ).toBe(false);
    expect(await agregarFestivo(cliente, "2027-02-30", "Fumigación")).toEqual({
      ok: false,
      error: "La fecha no es válida.",
    });
    expect(await publicarDia(cliente, "mañana")).toEqual({ ok: false, mensaje: "Revisa el día." });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("guardarSala: manda a la base los nombres de columna y devuelve el id", async () => {
    rpc.mockResolvedValue({ data: ID, error: null });
    expect(await guardarSala(cliente, ID, { nombre: "Sala 3", ofreceHuecos: false }, 4)).toEqual({
      ok: true,
      id: ID,
    });
    expect(rpc).toHaveBeenCalledWith("fn_guardar_sala", {
      p_sala: ID,
      p_datos: { nombre: "Sala 3", ofrece_huecos: false },
      p_version: 4,
    });
  });

  it("traducen el error de la base", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: "40001", message: "x" } });
    expect(await quitarSala(cliente, ID)).toEqual({
      ok: false,
      error: "Alguien cambió esto mientras lo editabas. Vuelve a cargar.",
      codigo: "conflicto",
    });
    rpc.mockResolvedValueOnce({ data: null, error: { code: "P0001", message: "Tiene cirugías." } });
    expect(await quitarSala(cliente, ID)).toEqual({
      ok: false,
      error: "Tiene cirugías.",
      codigo: "regla",
    });
    rpc.mockResolvedValueOnce({ data: null, error: { code: "42501" } });
    expect(await publicarDia(cliente, "2027-01-06")).toEqual({
      ok: false,
      mensaje: "Solo el jefe del servicio y su suplente publican la programación.",
    });
  });
});

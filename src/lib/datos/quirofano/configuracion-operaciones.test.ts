import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { guardarServicioHospital, quitarServicioHospital } from "./configuracion-operaciones";
import { agregarFestivo } from "./festivos-operaciones";
import { publicarDia } from "./publicacion-operaciones";

const rpc = vi.fn();
const cliente = { schema: () => ({ rpc }) } as unknown as ClienteSupabase;
const ID = "00000000-0000-0000-0000-000000000001";

beforeEach(() => rpc.mockReset());

describe("casos de uso de configuración, festivos y publicación (sin Next)", () => {
  it("validan la forma antes de ir a la base", async () => {
    expect(await quitarServicioHospital(cliente, "no-es-id")).toEqual({
      ok: false,
      error: "Revisa los datos.",
      codigo: "datos",
    });
    expect((await guardarServicioHospital(cliente, "x", { nombre: "Uro" }, null)).ok).toBe(false);
    expect(await agregarFestivo(cliente, "2027-02-30", "Fumigación")).toEqual({
      ok: false,
      error: "La fecha no es válida.",
    });
    expect(await publicarDia(cliente, "mañana")).toEqual({ ok: false, mensaje: "Revisa el día." });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("guardarServicioHospital: manda a la base los nombres de columna y devuelve el id", async () => {
    rpc.mockResolvedValue({ data: ID, error: null });
    expect(
      await guardarServicioHospital(cliente, ID, { abreviatura: "URO", opera: true }, 4),
    ).toEqual({ ok: true, id: ID });
    expect(rpc).toHaveBeenCalledWith("fn_guardar_servicio_hospital", {
      p_servicio: ID,
      p_datos: { abreviatura: "URO", opera: true },
      p_version: 4,
    });
  });

  it("traducen el error de la base", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: "40001", message: "x" } });
    expect(await quitarServicioHospital(cliente, ID)).toEqual({
      ok: false,
      error: "Alguien cambió esto mientras lo editabas. Vuelve a cargar.",
      codigo: "conflicto",
    });
    rpc.mockResolvedValueOnce({ data: null, error: { code: "P0001", message: "Tiene cirugías." } });
    expect(await quitarServicioHospital(cliente, ID)).toEqual({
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

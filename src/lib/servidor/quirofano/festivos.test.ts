import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
const refresh = vi.fn();
vi.mock("next/cache", () => ({ refresh: () => refresh() }));
vi.mock("@/lib/datos/servidor", () => ({
  clienteServidor: async () => ({ schema: () => ({ rpc }) }),
}));

const { agregarFestivo, anularCambioFestivo, quitarFestivo } = await import("./festivos");

beforeEach(() => {
  rpc.mockReset();
  refresh.mockReset();
});

describe("acciones de festivos (0870)", () => {
  it("quitar: solo uno de fábrica; la base pone el nombre", async () => {
    expect(await quitarFestivo("2027-05-11")).toEqual({
      ok: false,
      error: "Ese día no es festivo de fábrica.",
    });
    expect(rpc).not.toHaveBeenCalled();
    rpc.mockResolvedValue({ data: "id-1", error: null });
    expect(await quitarFestivo("2027-05-10")).toEqual({ ok: true, id: "id-1" });
    expect(rpc).toHaveBeenCalledWith("fn_guardar_festivo", {
      p_fecha: "2027-05-10",
      p_nombre: "",
      p_cambio: "quitado",
      p_version: undefined,
    });
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("agregar: nombre limpio, de 1 a 80; con la versión del cambio que reemplaza", async () => {
    expect((await agregarFestivo("2027-01-06", "   ")).ok).toBe(false);
    expect((await agregarFestivo("2027-01-06", "x".repeat(81))).ok).toBe(false);
    expect((await agregarFestivo("2027-02-30", "Fumigación")).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
    rpc.mockResolvedValue({ data: "id-2", error: null });
    await agregarFestivo("2027-01-06", "  Fumigación   de quirófanos ", 3);
    expect(rpc).toHaveBeenCalledWith("fn_guardar_festivo", {
      p_fecha: "2027-01-06",
      p_nombre: "Fumigación de quirófanos",
      p_cambio: "agregado",
      p_version: 3,
    });
  });

  it("los errores de la base, en llano y sin refrescar", async () => {
    for (const [code, texto] of [
      ["42501", "Solo el jefe del servicio anfitrión o su suplente."],
      ["PT409", "Alguien más lo cambió. Vuelve a cargar."],
      ["P0002", "Ese cambio ya no está. Vuelve a cargar."],
      ["XX000", "No se pudo. Vuelve a intentarlo."],
    ]) {
      rpc.mockResolvedValueOnce({ data: null, error: { code } });
      expect(await anularCambioFestivo("00000000-0000-0000-0000-000000000001", 1)).toEqual({
        ok: false,
        error: texto,
        ...(code === "PT409" ? { codigo: "conflicto" } : {}),
      });
    }
    expect(refresh).not.toHaveBeenCalled();
  });

  it("anular: id y versión válidos antes de ir a la base", async () => {
    expect((await anularCambioFestivo("no-es-id", 1)).ok).toBe(false);
    expect((await anularCambioFestivo("00000000-0000-0000-0000-000000000001", 0)).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
    rpc.mockResolvedValue({ data: null, error: null });
    expect(await anularCambioFestivo("00000000-0000-0000-0000-000000000001", 2)).toEqual({
      ok: true,
    });
    expect(rpc).toHaveBeenCalledWith("fn_anular_festivo", {
      p_festivo: "00000000-0000-0000-0000-000000000001",
      p_version: 2,
    });
  });
});

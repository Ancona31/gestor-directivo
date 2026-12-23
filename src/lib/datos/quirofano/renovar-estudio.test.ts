import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { PuntoProtocolo } from "@/lib/dominio/quirofano/vigencias";
import { renovarEstudio } from "./solicitud-externa-operaciones";

const rpc = vi.fn();
const cliente = { schema: () => ({ rpc }) } as unknown as ClienteSupabase;
const ID = "00000000-0000-0000-0000-000000000001";

beforeEach(() => rpc.mockReset());

describe("la fecha del estudio nuevo", () => {
  it("manda la cirugía, el punto y la fecha", async () => {
    rpc.mockResolvedValue({ error: null });
    expect(await renovarEstudio(cliente, ID, "laboratorios", "2026-12-23")).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("fn_renovar_estudio_externa", {
      p_cirugia: ID,
      p_punto: "laboratorios",
      p_fecha: "2026-12-23",
    });
  });
  it("con la forma mal no llega a la base", async () => {
    expect((await renovarEstudio(cliente, "x", "vpo", "2026-12-23")).ok).toBe(false);
    expect((await renovarEstudio(cliente, ID, "otro" as PuntoProtocolo, "2026-12-23")).ok).toBe(
      false,
    );
    expect((await renovarEstudio(cliente, ID, "vpo", "")).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("dice por qué no: sin permiso con texto fijo; la regla, con el de la base", async () => {
    rpc.mockResolvedValue({ error: { code: "42501", message: "interno" } });
    expect(await renovarEstudio(cliente, ID, "vpa", "2026-12-23")).toEqual({
      ok: false,
      error: "Solo quien la mandó pone la fecha del estudio.",
    });
    rpc.mockResolvedValue({
      error: { code: "22023", message: "Con esa fecha también está vencido" },
    });
    expect(await renovarEstudio(cliente, ID, "vpa", "2026-06-01")).toEqual({
      ok: false,
      error: "Con esa fecha también está vencido",
    });
  });
});

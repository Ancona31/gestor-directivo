import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { buscarEnAnteriores, leerConcentrado } from "./solicitudes-servicio";

const rpc = vi.fn();
const cliente = { schema: () => ({ rpc }) } as unknown as ClienteSupabase;
const fila = {
  solicitud_id: "s1",
  cirugia_id: "c1",
  paciente: "Paciente Ficticio",
  estado: "retirada",
  cerrada_por: "medico",
  cerrada_el: "2026-08-01",
  historial: [],
};

beforeEach(() => rpc.mockReset());

describe("las cerradas por tramos", () => {
  it("la primera carga trae el tramo con su corte y cuántas faltan", async () => {
    rpc.mockResolvedValue({
      data: { desde: "2026-09-23", meses: 3, anteriores: 1000, filas: [fila] },
      error: null,
    });
    const r = await leerConcentrado(cliente);
    expect(rpc).toHaveBeenCalledWith("concentrado_solicitudes", { p_meses: 0 });
    expect(r).toMatchObject({ desde: "2026-09-23", meses: 3, anteriores: 1000 });
    expect(r.solicitudes[0]).toMatchObject({
      solicitudId: "s1",
      estado: "retirada",
      cerradaPor: "medico",
      cerradaEl: "2026-08-01",
    });
  });

  it("«Ver más» manda los meses ya mostrados; el buscador, el texto y los meses", async () => {
    rpc.mockResolvedValue({ data: { total: 80, filas: [fila] }, error: null });
    await leerConcentrado(cliente, 6);
    expect(rpc).toHaveBeenLastCalledWith("concentrado_solicitudes", { p_meses: 6 });
    const r = await buscarEnAnteriores(cliente, "ficticio", 6);
    expect(rpc).toHaveBeenLastCalledWith("concentrado_buscar", { p_texto: "ficticio", p_meses: 6 });
    expect(r.total).toBe(80);
    expect(r.solicitudes).toHaveLength(1);
  });

  it("si la base falla, avisa (no regresa una lista incompleta)", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "interno" } });
    await expect(leerConcentrado(cliente)).rejects.toThrow();
    await expect(buscarEnAnteriores(cliente, "abc", 3)).rejects.toThrow();
  });
});

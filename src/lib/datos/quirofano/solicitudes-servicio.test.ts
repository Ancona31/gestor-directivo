import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { buscarEnAnteriores, leerConcentrado, leerMedicosDeBase } from "./solicitudes-servicio";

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
    expect(rpc).toHaveBeenCalledWith("concentrado_solicitudes", { p_meses: 0, p_mias: false });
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
    expect(rpc).toHaveBeenLastCalledWith("concentrado_solicitudes", { p_meses: 6, p_mias: false });
    const r = await buscarEnAnteriores(cliente, "ficticio", 6);
    expect(rpc).toHaveBeenLastCalledWith("concentrado_buscar", {
      p_texto: "ficticio",
      p_meses: 6,
      p_mias: false,
    });
    expect(r.total).toBe(80);
    expect(r.solicitudes).toHaveLength(1);
  });

  it("«Mis solicitudes» pide solo las propias, y lee lo de sus estudios", async () => {
    const estudios = {
      faltan: ["vpa", "otro"],
      por: { vpo: { nombre: "Dra. Ficticia", en: "2026-12-20T16:00:00Z" }, vpa: null },
      piso: null,
    };
    rpc.mockResolvedValue({ data: { filas: [{ ...fila, estudios }] }, error: null });
    const r = await leerConcentrado(cliente, 0, true);
    expect(rpc).toHaveBeenLastCalledWith("concentrado_solicitudes", { p_meses: 0, p_mias: true });
    expect(r.solicitudes[0].estudios).toEqual({
      faltan: ["vpa"],
      por: { vpo: { nombre: "Dra. Ficticia", en: "2026-12-20T16:00:00Z" } },
      piso: null,
    });
    await buscarEnAnteriores(cliente, "abc", 3, true);
    expect(rpc.mock.lastCall?.[1]).toMatchObject({ p_mias: true });
  });

  it("si la base falla, avisa (no regresa una lista incompleta)", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "interno" } });
    await expect(leerConcentrado(cliente)).rejects.toThrow();
    await expect(buscarEnAnteriores(cliente, "abc", 3)).rejects.toThrow();
  });
});

describe("los médicos de base del servicio", () => {
  const conRespuesta = (r: unknown) => {
    const consulta = { select: vi.fn(), eq: vi.fn(), order: vi.fn() };
    consulta.select.mockReturnValue(consulta);
    consulta.eq.mockReturnValue(consulta);
    consulta.order.mockResolvedValue(r);
    const from = vi.fn(() => consulta);
    return { cliente: { from } as unknown as ClienteSupabase, consulta, from };
  };

  it("una sola lectura; la matrícula llega sola o en lista", async () => {
    const p = { nombre_completo: "Dr. Ficticio", activo: true };
    const { cliente, consulta, from } = conRespuesta({
      data: [
        { ...p, id: "a", medicos_base: { matricula: "71000001" } },
        { ...p, id: "b", medicos_base: [{ matricula: "71000002" }] },
        { ...p, id: "c", activo: false, medicos_base: null },
      ],
      error: null,
    });
    const r = await leerMedicosDeBase(cliente);
    expect(from).toHaveBeenCalledTimes(1);
    expect(consulta.eq).toHaveBeenCalledWith("tipo", "medico_base");
    expect(r.map((m) => [m.id, m.matricula, m.activo])).toEqual([
      ["a", "71000001", true],
      ["b", "71000002", true],
      ["c", null, false],
    ]);
  });

  it("si la base falla, avisa", async () => {
    const { cliente } = conRespuesta({ data: null, error: { code: "42501", message: "interno" } });
    await expect(leerMedicosDeBase(cliente)).rejects.toThrow();
  });
});

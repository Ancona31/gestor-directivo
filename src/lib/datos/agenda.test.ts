import { beforeEach, describe, expect, it, vi } from "vitest";
import { congelar } from "@/lib/dominio/guardado";
import { cambiarAusencia, crearAusencia, leerAgenda, marcarSinVacaciones } from "./agenda";
import type { SesionJefe } from "./jefatura/comun";

const respuesta: { data: unknown; error: Record<string, unknown> | null } = {
  data: null,
  error: null,
};
const rpc = vi.fn(async (..._: unknown[]) => respuesta);
const s = {
  cliente: { schema: () => ({ rpc }) },
  jefe: { id: "j1", nombre: "Jefa", servicioId: "s1", unidadId: "u1", titular: true },
} as unknown as SesionJefe;
const datos = {
  tipo: "curso" as const,
  desde: "2030-01-07",
  hasta: "2030-01-11",
  suplente: null,
  cubre: [],
};

beforeEach(() => {
  respuesta.data = null;
  respuesta.error = null;
  rpc.mockClear();
});

describe("agenda", () => {
  it("no pide periodos al revés ni de más de 62 días", async () => {
    expect(await leerAgenda(s.cliente, "2030-01-02", "2030-01-01")).toBeNull();
    expect(await leerAgenda(s.cliente, "2030-01-01", "2030-03-05")).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
    respuesta.data = { eventos: [] };
    expect(await leerAgenda(s.cliente, "2030-01-01", "2030-03-04")).toEqual({ eventos: [] });
  });

  it("al cambiar manda solo lo tocado, con lo visto y la clave", async () => {
    respuesta.data = { id: "a1" };
    const visto = congelar({ hasta: "2030-01-11", guardias: {} });
    const r = await cambiarAusencia(s, "a1", "p1", { hasta: "2030-01-14" }, { visto, clave: "k" });
    expect(r.resultado).toEqual({ ok: true, valor: { id: "a1" } });
    expect(rpc).toHaveBeenCalledWith("fn_guardar_ausencia", {
      p_id: "a1",
      p_persona: "p1",
      p_datos: { hasta: "2030-01-14" },
      p_guardias: {},
      p_visto: visto,
      p_clave: "k",
    });
  });

  it("cada error dice lo que pasó", async () => {
    const caso = async (error: Record<string, unknown>) => {
      respuesta.error = { message: "", ...error };
      return crearAusencia(s, "p1", datos, "k");
    };
    expect(await caso({ code: "23P01" })).toMatchObject({
      resultado: { error: "Ya tiene una ausencia en esas fechas." },
    });
    expect(await caso({ code: "P0002", hint: "suplente_no_valido" })).toMatchObject({
      resultado: { error: "Ese suplente ya no está en el servicio. Elige otro." },
      refrescar: true,
    });
    expect(await caso({ code: "P0002" })).toMatchObject({
      resultado: { error: "Ya no está. Se recargó la agenda." },
      refrescar: true,
    });
    respuesta.error = { message: "", code: "23P01" };
    const r = await marcarSinVacaciones(s, { desde: "a", hasta: "b", motivo: null }, "k");
    expect(r.resultado).toMatchObject({ error: "Ya hay fechas sin vacaciones en esos días." });
  });
});

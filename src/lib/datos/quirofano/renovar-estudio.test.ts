import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { renovarEstudios, type EnvioEstudios } from "./solicitud-externa-operaciones";

const rpc = vi.fn();
const cliente = { schema: () => ({ rpc }) } as unknown as ClienteSupabase;
const ID = "00000000-0000-0000-0000-000000000001";
const CLAVE = "00000000-0000-0000-0000-000000000002";
const envio = (c: Partial<EnvioEstudios> = {}): EnvioEstudios => ({
  fechas: { laboratorios: "2026-12-23", vpa: "2026-12-20" },
  visto: { laboratorios: "2026-08-01", vpa: "2026-08-02" },
  clave: CLAVE,
  ...c,
});

beforeEach(() => rpc.mockReset());

describe("actualizar los estudios de una solicitud", () => {
  it("manda las fechas nuevas, lo visto y la clave; dice qué falta y si se avisó", async () => {
    rpc.mockResolvedValue({ data: { faltan: ["vpo", "otro"], avisada: false }, error: null });
    expect(await renovarEstudios(cliente, ID, envio())).toEqual({
      ok: true,
      faltan: ["vpo"],
      avisada: false,
    });
    expect(rpc).toHaveBeenCalledWith("fn_renovar_estudios_externa", {
      p_cirugia: ID,
      p_fechas: { laboratorios: "2026-12-23", vpa: "2026-12-20" },
      p_visto: { laboratorios: "2026-08-01", vpa: "2026-08-02" },
      p_clave: CLAVE,
    });
  });

  it("con la forma mal no llega a la base", async () => {
    for (const [id, e] of [
      ["x", envio()],
      [ID, envio({ clave: "x" })],
      [ID, envio({ fechas: {} })],
      [ID, envio({ fechas: { vpo: "" } })],
    ] as const)
      expect((await renovarEstudios(cliente, id, e)).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("dice por qué no: sin permiso con texto fijo; la regla, con el de la base", async () => {
    rpc.mockResolvedValue({ error: { code: "42501", message: "interno" } });
    expect(await renovarEstudios(cliente, ID, envio())).toEqual({
      ok: false,
      error: "Solo quien la mandó o la jefatura actualizan sus estudios.",
    });
    const message = "Ya está internado: sus estudios se capturan en Piso";
    rpc.mockResolvedValue({ error: { code: "P0001", message, hint: "internado" } });
    expect(await renovarEstudios(cliente, ID, envio())).toMatchObject({
      ok: false,
      error: message,
    });
  });

  it("si otra persona ya la cambió, regresa lo que hay para elegir", async () => {
    const datos = [{ dato: "laboratorios", ahora: "2026-12-22", por: null, en: null }];
    rpc.mockResolvedValue({
      error: { code: "PT409", hint: "dato_cambio", details: JSON.stringify({ datos }) },
    });
    expect(await renovarEstudios(cliente, ID, envio())).toMatchObject({
      ok: false,
      choque: { tipo: "cambio", datos },
    });
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { vistoMarcados } from "@/lib/dominio/quirofano/choque-servicio";
import {
  elegirServiciosHospital,
  guardarServicioHospital,
  quitarServicioHospital,
} from "./configuracion-operaciones";
import { agregarFestivo } from "./festivos-operaciones";
import { guardarVigencias } from "./solicitud-externa-operaciones";

const rpc = vi.fn();
const cliente = { schema: () => ({ rpc }) } as unknown as ClienteSupabase;
const ID = "00000000-0000-0000-0000-000000000001";

beforeEach(() => rpc.mockReset());

describe("casos de uso de configuración y festivos (sin Next)", () => {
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

  it("mandan lo que se veía y la clave, y dicen qué hay si otra persona ya lo cambió", async () => {
    const visto = vistoMarcados([ID]);
    rpc.mockResolvedValueOnce({ data: null, error: null });
    expect(await elegirServiciosHospital(cliente, [], { visto, clave: ID })).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("fn_elegir_servicios_hospital", {
      p_marcados: [],
      p_visto: { marcados: [ID] },
      p_clave: ID,
    });
    expect((await elegirServiciosHospital(cliente, [], { clave: "x" })).ok).toBe(false);
    rpc.mockResolvedValueOnce({
      data: null,
      error: {
        code: "PT409",
        message: "x",
        hint: "dato_cambio",
        details: '{"datos": [{"dato": "nombre", "ahora": "Uro", "por": null, "en": null}]}',
      },
    });
    expect(await guardarServicioHospital(cliente, ID, { nombre: "Urología" }, null)).toMatchObject({
      ok: false,
      choque: { datos: [{ dato: "nombre", ahora: "Uro" }] },
    });
    rpc.mockResolvedValueOnce({ data: { cambio: false }, error: null });
    expect(await quitarServicioHospital(cliente, ID, ID)).toEqual({ ok: true, cambio: false });
  });

  it("vigencias: devuelve las cuatro como quedaron", async () => {
    rpc.mockResolvedValueOnce({
      data: { vpo: 9, vpa: 3, laboratorios: 4, espera: 20 },
      error: null,
    });
    const v = { vpo: 6, vpa: 3, laboratorios: 4, espera: 20 };
    expect(await guardarVigencias(cliente, v, null)).toEqual({ ok: true, valor: { ...v, vpo: 9 } });
  });

  it("traducen el error de la base", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: "PT409", message: "x" } });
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
  });
});

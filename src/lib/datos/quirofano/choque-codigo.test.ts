import { describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import {
  completarCodigo as completarEnLaMesa,
  corregirProcedimiento as corregirEnLaMesa,
} from "./mesa/operaciones";
import { completarCodigo, corregirProcedimiento } from "./programar";
import { vistoDeProcedimiento } from "@/lib/dominio/quirofano/corregir-procedimiento";

const ID = "11111111-1111-4111-8111-111111111111";
const choque = (dato: string, codigo: string) => ({
  code: "PT409",
  message: "x",
  hint: "dato_cambio",
  details: JSON.stringify({
    datos: [{ dato, ahora: { codigo, texto: "Suyo" }, por: null, en: null }],
  }),
});
function cliente(error: unknown, filas: unknown = []) {
  const lee = vi.fn(async () => {
    if (filas instanceof Error) throw filas;
    return { data: filas };
  });
  const from = vi.fn(() => ({ select: () => ({ in: lee }) }));
  const rpc = async () => ({ data: { cambio: true }, error });
  return { from, lee, bd: { from, schema: () => ({ rpc }) } as unknown as ClienteSupabase };
}
const operacion = { codigo: "47.09", complemento: "Abierta" };

describe("el choque de un código trae los nombres del catálogo", () => {
  it("los dos, en una lectura y aparte de lo que se compara", async () => {
    const c = cliente(choque("operacion", "47.01"), [
      { codigo: "47.01", descripcion: "Apendicectomía laparoscópica" },
      { codigo: "47.09", descripcion: "Otra apendicectomía" },
    ]);
    const nombres = { "47.01": "Apendicectomía laparoscópica", "47.09": "Otra apendicectomía" };
    const r = await completarCodigo(c.bd, ID, { operacion });
    expect(r).toMatchObject({
      nombres,
      choque: { datos: [{ ahora: { codigo: "47.01", texto: "Suyo" } }] },
    });
    expect(c.from.mock.calls).toEqual([["cat_cie9"]]);
    expect(c.lee).toHaveBeenCalledWith("codigo", ["47.01", "47.09"]);
    expect(
      await completarEnLaMesa(c.bd, { ref: { tipo: "cirugia", id: ID }, operacion }),
    ).toMatchObject({ nombres });
  });

  it("el diagnóstico, del suyo; si el catálogo falla, el choque llega igual", async () => {
    const c = cliente(choque("diagnostico", "S72.0"), new Error("sin red"));
    const r = await completarCodigo(c.bd, ID, {
      diagnostico: { codigo: "S42.2", complemento: "Húmero" },
    });
    expect(c.from).toHaveBeenCalledWith("cat_diagnosticos");
    expect(c.lee).toHaveBeenCalledWith("cie10", ["S72.0", "S42.2"]);
    expect(r).toMatchObject({ ok: false, nombres: {}, choque: { tipo: "cambio" } });
  });

  it("sin choque no se lee el catálogo", async () => {
    for (const error of [null, { code: "P0001", message: "x" }]) {
      const c = cliente(error);
      await completarCodigo(c.bd, ID, { operacion });
      await completarEnLaMesa(c.bd, { ref: { tipo: "cirugia", id: ID }, operacion });
      expect(c.from).not.toHaveBeenCalled();
    }
  });

  it("al corregir el procedimiento, igual en «Mi servicio» y en la mesa; sin lo visto no se manda", async () => {
    const visto = vistoDeProcedimiento({ codigo: "47.09", complemento: "Abierta" });
    const d = { programacionId: ID, operacion: { codigo: "47.11", complemento: "Otra" }, visto };
    for (const corregir of [corregirProcedimiento, corregirEnLaMesa]) {
      const c = cliente(choque("operacion", "47.01"), [
        { codigo: "47.01", descripcion: "Apendicectomía laparoscópica" },
      ]);
      expect(await corregir(c.bd, d)).toMatchObject({
        ok: false,
        nombres: { "47.01": "Apendicectomía laparoscópica" },
      });
      expect((await corregir(cliente(null).bd, d)).ok).toBe(true);
      const sinVisto = { ...d, visto: undefined as unknown as typeof visto };
      expect(await corregir(c.bd, sinVisto)).toMatchObject({ ok: false, codigo: "datos" });
      expect(await corregir(c.bd, { ...d, programacionId: "x" })).toMatchObject({ ok: false });
    }
  });
});

import { describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { congelar } from "@/lib/dominio/guardado";
import { guardarDatos } from "./operaciones";

const ID = "11111111-1111-4111-8111-111111111111";
const datos = { programacionId: ID, version: 3, cirujanoId: null, sangre: null, notas: "Torre" };
const cliente = (respuesta: { data?: unknown; error?: unknown }) => {
  const rpc = vi.fn().mockResolvedValue({ data: null, error: null, ...respuesta });
  return { rpc, bd: { schema: () => ({ rpc }) } as unknown as ClienteSupabase };
};

describe("guardarDatos", () => {
  it("manda lo visto y la clave; sin ellos, como antes", async () => {
    const { rpc, bd } = cliente({ data: { programacion_id: ID } });
    const visto = congelar({ notas: null });
    expect(await guardarDatos(bd, { ...datos, visto, clave: ID })).toMatchObject({ ok: true });
    expect(rpc).toHaveBeenLastCalledWith(
      "fn_ms_datos",
      expect.objectContaining({ p_version: 3, p_visto: { notas: null }, p_clave: ID }),
    );
    await guardarDatos(bd, datos);
    expect(rpc.mock.lastCall![1]).toMatchObject({ p_visto: undefined, p_clave: undefined });
  });

  it("no manda un visto o una clave con mala forma", async () => {
    const { rpc, bd } = cliente({});
    expect(await guardarDatos(bd, { ...datos, clave: "x" })).toMatchObject({ codigo: "datos" });
    const raro = congelar({ cama: "1" }) as never;
    expect(await guardarDatos(bd, { ...datos, visto: raro })).toMatchObject({ codigo: "datos" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("el choque llega entero; un rechazo por versión no es un choque", async () => {
    const details = JSON.stringify({
      datos: [
        { dato: "notas", ahora: "Arco", por: { nombre: "Beto" }, en: "2026-12-26T10:00:00Z" },
      ],
    });
    const { bd } = cliente({
      error: { code: "PT409", message: "x", hint: "dato_cambio", details },
    });
    expect(await guardarDatos(bd, datos)).toMatchObject({
      ok: false,
      codigo: "conflicto",
      choque: { tipo: "cambio", datos: [{ dato: "notas", ahora: "Arco" }] },
    });
    const v = cliente({ error: { code: "PT409", message: "x", hint: "conflicto_version" } });
    expect(await guardarDatos(v.bd, datos)).not.toHaveProperty("choque");
  });
});

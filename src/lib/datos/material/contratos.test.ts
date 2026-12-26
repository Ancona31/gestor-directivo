import { describe, expect, it, vi } from "vitest";
import { congelar } from "@/lib/dominio/guardado";
import type { ClienteSupabase } from "./comun";
import {
  anotarExtension,
  guardarContrato,
  guardarEmpresa,
  moverClave,
  ponerPrecio,
} from "./contratos";

const ID = "11111111-1111-4111-8111-111111111111";
const OTRO = "22222222-2222-4222-8222-222222222222";
const CLAVE = "33333333-3333-4333-8333-333333333333";
const EN = "2026-12-25T16:42:00.000Z";

function clienteDe(respuestas: Record<string, { data?: unknown; error?: unknown }> = {}) {
  const rpc = vi.fn(async (nombre: string, args?: unknown) => ({
    data: null,
    error: null,
    args,
    ...respuestas[nombre],
  }));
  const de = (nombre: string) => rpc.mock.calls.find((c) => c[0] === nombre)?.[1];
  return { cliente: { schema: () => ({ rpc }) } as unknown as ClienteSupabase, rpc, de };
}
const choca = (dato: string, ahora: unknown) => ({
  error: {
    code: "PT409",
    message: "Alguien lo cambió",
    hint: "dato_cambio",
    details: JSON.stringify({
      datos: [
        { dato, ahora, por: { nombre: "Beto Jefe", tipo: "jefe", grado: null, tu: false }, en: EN },
      ],
    }),
  },
});

describe("cada guardado manda lo visto y su clave", () => {
  const empresa = { nombre: "Ficticia", contacto: null, telefono: null, correo: null };
  const datosEmpresa = { nombre: "Ficticia", contacto: "", telefono: "999", correo: "" };
  const contrato = {
    numero: "LP-1",
    anio: 2026,
    vigente_desde: "2026-01-01",
    vigente_hasta: "2026-12-31",
    partida: null,
    monto_minimo: null,
    monto_maximo: null,
  };
  const datosContrato = {
    numero: "LP-1",
    anio: "2026",
    desde: "2026-01-01",
    hasta: "2026-12-31",
    partida: "Partida 3",
    montoMinimo: "",
    montoMaximo: "",
  };

  it("empresa, contrato, precio y mover", async () => {
    const c = clienteDe();
    const con = <T extends object>(x: T) => ({ visto: congelar(x), clave: CLAVE });
    await guardarEmpresa(c.cliente, ID, datosEmpresa, 1, con(empresa));
    await guardarContrato(c.cliente, ID, OTRO, datosContrato, 1, con(contrato));
    await ponerPrecio(c.cliente, ID, 300, 1, con({ precio: 100 }));
    await moverClave(c.cliente, ID, OTRO, ID, 1, con({ grupo: ID }));
    expect(c.de("fn_guardar_empresa_proveedora")).toMatchObject({
      p_telefono: "999",
      p_visto: empresa,
      p_clave: CLAVE,
    });
    expect(c.de("fn_guardar_contrato_material")).toMatchObject({
      p_partida: "Partida 3",
      p_visto: contrato,
      p_clave: CLAVE,
    });
    expect(c.de("fn_poner_precio_contrato")).toMatchObject({
      p_visto: { precio: 100 },
      p_clave: CLAVE,
    });
    expect(c.de("fn_mover_clave_contrato")).toMatchObject({
      p_visto: { grupo: ID },
      p_clave: CLAVE,
    });
  });

  it("la extensión lleva la clave: repetirla no suma dos veces", async () => {
    const c = clienteDe();
    await anotarExtension(c.cliente, ID, OTRO, "2026-06-01", 400000, " Oficio ", CLAVE);
    expect(c.de("fn_anotar_extension_contrato")).toEqual({
      p_contrato: ID,
      p_desde: "2026-06-01",
      p_monto: 400000,
      p_nota: "Oficio",
      p_clave: CLAVE,
    });
  });

  it("sin lo visto o sin clave no llega a la base", async () => {
    const c = clienteDe();
    for (const g of [undefined, { visto: null, clave: CLAVE }, { visto: {}, clave: "x" }])
      expect((await ponerPrecio(c.cliente, ID, 1, 1, g as never)).resultado.ok).toBe(false);
    expect(
      (await anotarExtension(c.cliente, ID, OTRO, "2026-06-01", 1, "", null)).resultado.ok,
    ).toBe(false);
    expect(c.rpc).not.toHaveBeenCalled();
  });
});

describe("si otra persona ya lo cambió", () => {
  const g = { visto: congelar({ precio: 100 }), clave: CLAVE };
  it("dice qué hay, quién y cuándo, y recarga", async () => {
    const { cliente } = clienteDe({ fn_poner_precio_contrato: choca("precio", 250) });
    expect(await ponerPrecio(cliente, ID, 300, 1, g)).toMatchObject({
      refrescar: true,
      resultado: {
        ok: false,
        choque: {
          tipo: "cambio",
          datos: [{ dato: "precio", ahora: 250, por: { nombre: "Beto Jefe" }, en: EN }],
        },
      },
    });
  });
  it("con la protección apagada, el mensaje de siempre y sin tarjeta", async () => {
    const error = { code: "PT409", message: "x", hint: "conflicto_version" };
    const { cliente } = clienteDe({ fn_poner_precio_contrato: { error } });
    const r = await ponerPrecio(cliente, ID, 300, 1, g);
    expect(r).toEqual({
      refrescar: true,
      resultado: { ok: false, error: expect.stringContaining("al mismo tiempo"), viejo: true },
    });
  });
  it("la extensión que otra persona quitó: se dice, con la protección encendida o apagada", async () => {
    const viejo = { error: { code: "PT409", message: "x", hint: "conflicto_version" } };
    for (const r of [viejo, choca("extension", null)]) {
      const { cliente } = clienteDe({ fn_anotar_extension_contrato: r });
      const s = await anotarExtension(cliente, ID, OTRO, "2026-06-01", 400000, "", CLAVE);
      expect(s).toMatchObject({
        refrescar: true,
        resultado: { ok: false, error: expect.stringContaining("quitó esta extensión") },
      });
    }
  });
});

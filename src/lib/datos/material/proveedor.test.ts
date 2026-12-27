import { describe, expect, it, vi } from "vitest";
import { congelar } from "@/lib/dominio/guardado";
import type { LoQueVio } from "@/lib/material/proveedor";
import type { ClienteSupabase } from "./comun";
import { empresasDeCuentas, ligarPersona } from "./contratos";
import { leerPaginaDelProveedor, responderMaterial } from "./proveedor";

function clienteDe(respuestas: Record<string, { data?: unknown; error?: unknown }>) {
  const rpc = vi.fn(async (nombre: string, args?: unknown) => ({
    data: null,
    error: null,
    args,
    ...respuestas[nombre],
  }));
  return { cliente: { schema: () => ({ rpc }) } as unknown as ClienteSupabase, rpc };
}
const ID = "11111111-1111-4111-8111-111111111111";
const OTRO = "22222222-2222-4222-8222-222222222222";
const CLAVE = "33333333-3333-4333-8333-333333333333";
const vista = (empresa: string | null) => ({ visto: congelar({ empresa }), clave: CLAVE });
const respuesta = {
  solicitudId: ID,
  fecha: "2026-06-17",
  tengo: [ID],
  noTengo: [],
  nota: " ",
  visto: congelar<LoQueVio>({ [ID]: "pendiente", nota: null }),
  clave: OTRO,
};

describe("contestar", () => {
  it("manda las dos listas y el día a la vista; sin nota, nada", async () => {
    const { cliente, rpc } = clienteDe({
      fn_responder_material: { data: { estado: "confirmado" } },
    });
    expect(await responderMaterial(cliente, respuesta)).toEqual({
      resultado: { ok: true, estado: "confirmado" },
      refrescar: true,
    });
    expect(rpc).toHaveBeenCalledWith("fn_responder_material", {
      p_solicitud: ID,
      p_fecha: "2026-06-17",
      p_tengo: [ID],
      p_no_tengo: [],
      p_nota: undefined,
      p_visto: { [ID]: "pendiente", nota: null },
      p_clave: OTRO,
    });
  });
  it.each([
    [{ code: "PT409", hint: "conflicto_version" }, "cambio", true],
    [{ code: "P0002" }, "cambio", true],
    [{ code: "P0001", hint: "fuera_de_plazo" }, "plazo", true],
    [{ code: "42501", hint: "sin_empresa" }, "sin_empresa", true],
    [{ code: "42501" }, "sesion", false],
    [{ code: "XX000" }, "otro", false],
  ])("%o → %s", async (error, codigo, refrescar) => {
    const { cliente } = clienteDe({ fn_responder_material: { error } });
    const r = await responderMaterial(cliente, respuesta);
    expect(r).toMatchObject({ resultado: { ok: false, codigo }, refrescar });
  });
  it("su compañero contestó antes: el choque llega entero y no se refresca", async () => {
    const datos = [
      {
        dato: ID,
        ahora: "sin_existencia",
        por: { nombre: "Proveedora Uno", tipo: "proveedor", grado: null, tu: false },
        en: "2026-06-16T15:00:00Z",
      },
    ];
    const { cliente } = clienteDe({
      fn_responder_material: {
        error: { code: "PT409", hint: "dato_cambio", details: JSON.stringify({ datos }) },
      },
    });
    expect(await responderMaterial(cliente, respuesta)).toMatchObject({
      resultado: { ok: false, codigo: "choque", choque: { tipo: "cambio", datos } },
      refrescar: false,
    });
  });
  it("lo que no tiene forma no llega a la base", async () => {
    const { cliente, rpc } = clienteDe({});
    await responderMaterial(cliente, { ...respuesta, tengo: ["x"] });
    await responderMaterial(cliente, { ...respuesta, nota: "x".repeat(301) });
    await responderMaterial(cliente, { ...respuesta, clave: "x" });
    await responderMaterial(cliente, { ...respuesta, visto: [] as never });
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("la empresa de una cuenta al darle acceso", () => {
  const filas = [
    { id: ID, nombre: "Implantes Ficticios", activo: true },
    { id: OTRO, nombre: "Clavos Demo", activo: false },
  ];
  const pedir = (nombre: string, referencia: string | null) =>
    empresasDeCuentas(clienteDe({ empresas_proveedoras: { data: filas } }).cliente, [
      { nombre, referencia },
    ]);
  it("por id toma el nombre de Material; sin id, la encuentra por su nombre", async () => {
    const ligada = { ok: true, valor: [{ nombre: "Implantes Ficticios", referencia: ID }] };
    expect(await pedir("Otro nombre", ID)).toEqual(ligada);
    expect(await pedir("IMPLANTES  fictícios", null)).toEqual(ligada);
  });
  it("un id de otro servicio o desactivado no pasa; un nombre que no está queda sin ligar", async () => {
    expect(await pedir("X", "33333333-3333-4333-8333-333333333333")).toMatchObject({ ok: false });
    expect(await pedir("Clavos Demo", OTRO)).toMatchObject({ ok: false });
    expect(await pedir("Clavos Demo", null)).toEqual({
      ok: true,
      valor: [{ nombre: "Clavos Demo", referencia: null }],
    });
  });
  it("si Material no responde, no se da por buena", async () => {
    const { cliente } = clienteDe({ empresas_proveedoras: { error: { code: "XX000" } } });
    expect(await empresasDeCuentas(cliente, [{ nombre: "X", referencia: null }])).toMatchObject({
      ok: false,
    });
  });
});

describe("la página", () => {
  it("cuenta sin empresa ligada: lo dice y no pide nada más", async () => {
    const { cliente, rpc } = clienteDe({
      dia_del_proveedor: { error: { code: "42501", hint: "sin_empresa" } },
    });
    expect(await leerPaginaDelProveedor(cliente)).toEqual({ ok: false, codigo: "sin_empresa" });
    expect(rpc).toHaveBeenCalledTimes(1);
  });
  it("trae las canceladas; si no se pudieron leer, lo dice", async () => {
    const dia = { data: [{ hoy: "2026-06-17", tope: "2026-07-17", zona: "America/Tijuana" }] };
    const data = [{ solicitud_id: ID, paciente: "Ficticio Uno", fecha: "2026-06-18" }];
    const bien = clienteDe({
      dia_del_proveedor: dia,
      cirugias_canceladas_del_proveedor: { data },
    });
    expect(await leerPaginaDelProveedor(bien.cliente)).toMatchObject({
      ok: true,
      valor: { canceladas: [{ id: ID, paciente: "Ficticio Uno", fecha: "2026-06-18" }] },
    });
    const mal = clienteDe({
      dia_del_proveedor: dia,
      cirugias_canceladas_del_proveedor: { error: { code: "XX000" } },
    });
    expect(await leerPaginaDelProveedor(mal.cliente)).toEqual({ ok: false, codigo: "otro" });
  });
  it("el concentrado de «Esta semana» llega al domingo del hospital", async () => {
    const { cliente, rpc } = clienteDe({
      dia_del_proveedor: {
        data: [{ hoy: "2026-06-17", tope: "2026-07-17", zona: "America/Tijuana" }],
      },
    });
    expect((await leerPaginaDelProveedor(cliente)).ok).toBe(true);
    expect(rpc).toHaveBeenCalledWith("concentrado_material_proveedor", { p_hasta: "2026-06-21" });
  });
});

describe("ligar una cuenta con su empresa", () => {
  const empresa = { data: [{ id: ID, nombre: "Ficticia", activo: true, contratos: [] }] };
  it("manda a qué empresa la vio ligada y la clave contra repetidos", async () => {
    const { cliente, rpc } = clienteDe({ empresa_proveedora: empresa });
    expect((await ligarPersona(cliente, ID, OTRO, true, vista(null))).resultado.ok).toBe(true);
    expect(rpc).toHaveBeenCalledWith("fn_ligar_proveedor_material", {
      p_persona: OTRO,
      p_empresa: ID,
      p_visto: { empresa: null },
      p_clave: CLAVE,
    });
  });
  it("una empresa que no es de este servicio, o quitar a quien está en otra: no se toca nada", async () => {
    const ajena = clienteDe({ empresa_proveedora: { data: [] } });
    expect((await ligarPersona(ajena.cliente, ID, OTRO, true, vista(null))).resultado.ok).toBe(
      false,
    );
    const enOtra = clienteDe({
      empresa_proveedora: empresa,
      proveedores_del_servicio: { data: [{ personal_id: OTRO, nombre: "X", referencia: OTRO }] },
    });
    await ligarPersona(enOtra.cliente, ID, OTRO, false, vista(ID));
    for (const c of [ajena, enOtra])
      expect(c.rpc.mock.calls.map((x) => x[0])).not.toContain("fn_ligar_proveedor_material");
  });
});

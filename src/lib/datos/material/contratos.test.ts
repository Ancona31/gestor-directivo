import { describe, expect, it, vi } from "vitest";
import { congelar } from "@/lib/dominio/guardado";
import type { ClienteSupabase } from "./comun";
import { activarJuego, activarSistema } from "./sistemas";
import {
  activarContrato,
  activarEmpresa,
  agregarClavesAGrupo,
  anotarExtension,
  guardarContrato,
  guardarEmpresa,
  moverClave,
  ponerPrecio,
  quitarClave,
  quitarGrupo,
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

describe("activar, quitar y reponer mandan lo visto y su clave (1382)", () => {
  const activo = { visto: congelar({ activo: true }), clave: CLAVE };
  const puesta = { visto: congelar({ en_contrato: true }), clave: CLAVE };
  const quitada = { visto: congelar({ en_contrato: false }), clave: CLAVE };
  const claves = { visto: congelar({ claves: ["060.725.1642"] }), clave: CLAVE };
  type C = ClienteSupabase;
  const casos: [
    string,
    (c: C, g?: unknown) => Promise<{ resultado: unknown }>,
    { visto: object },
  ][] = [
    [
      "fn_activar_empresa_proveedora",
      (c, g = activo) => activarEmpresa(c, ID, false, 1, g as never),
      activo,
    ],
    [
      "fn_activar_contrato_material",
      (c, g = activo) => activarContrato(c, ID, OTRO, false, 1, g as never),
      activo,
    ],
    [
      "fn_activar_sistema_material",
      (c, g = activo) => activarSistema(c, ID, false, 1, g as never),
      activo,
    ],
    [
      "fn_activar_juego_material",
      (c, g = activo) => activarJuego(c, ID, false, 1, g as never),
      activo,
    ],
    [
      "fn_quitar_clave_contrato",
      (c, g = puesta) => quitarClave(c, ID, OTRO, true, 1, g as never),
      puesta,
    ],
    [
      "fn_reponer_clave_contrato",
      (c, g = quitada) => quitarClave(c, ID, OTRO, false, 1, g as never),
      quitada,
    ],
    [
      "fn_quitar_grupo_contrato",
      (c, g = claves) => quitarGrupo(c, ID, OTRO, 1, g as never),
      claves,
    ],
  ];
  it.each(casos)("%s", async (funcion, manda, g) => {
    const { cliente, de } = clienteDe({ [funcion]: choca("activo", true) });
    const { resultado } = await manda(cliente);
    expect(de(funcion)).toMatchObject({ p_visto: g.visto, p_clave: CLAVE });
    expect(resultado).toMatchObject({ ok: false, choque: { datos: [{ ahora: true }] } });
    const viejo = clienteDe({
      [funcion]: {
        error: { code: "PT409", message: "Alguien cambió esto", hint: "conflicto_version" },
      },
    });
    expect((await manda(viejo.cliente)).resultado).toMatchObject({ ok: false, viejo: true });
    const otro = clienteDe();
    expect(await manda(otro.cliente, { visto: g.visto })).toMatchObject({
      resultado: { ok: false },
    });
    expect(otro.rpc).not.toHaveBeenCalled();
  });
});

describe("agregar una clave a un grupo", () => {
  const PIEZA = "060.725.1642";
  const grupo = (claves: object[]) => ({
    data: [{ id: ID, nombre: "Cadera", contrato_id: OTRO, contrato_version: 4, claves }],
  });
  const agregar = (c: ClienteSupabase, clave: unknown = CLAVE) =>
    agregarClavesAGrupo(c, ID, [PIEZA], clave);

  it("manda su clave contra repetidos, y sin ella no llega a la base", async () => {
    const c = clienteDe({ grupo_contrato_material: grupo([{ clave: PIEZA }]) });
    expect((await agregar(c.cliente)).resultado).toMatchObject({ ok: true, valor: { id: ID } });
    expect(c.de("fn_agregar_grupos_contrato")).toEqual({
      p_contrato: OTRO,
      p_grupos: [{ nombre: "Cadera", claves: [PIEZA], pasar: false }],
      p_version: 4,
      p_clave: CLAVE,
    });
    const sin = clienteDe();
    expect((await agregar(sin.cliente, null)).resultado.ok).toBe(false);
    expect(sin.rpc).not.toHaveBeenCalled();
  });

  it("si se repite y otra persona ya la quitó, no dice que quedó y pide releer", async () => {
    const rechazada = clienteDe({
      grupo_contrato_material: grupo([]),
      fn_agregar_grupos_contrato: {
        error: { code: "PT409", message: "x", hint: "conflicto_version" },
      },
    });
    expect((await agregar(rechazada.cliente)).resultado).toMatchObject({ ok: false, viejo: true });
    const dice = clienteDe({
      grupo_contrato_material: grupo([]),
      fn_agregar_grupos_contrato: {
        error: {
          code: "PT409",
          message: "x",
          hint: "conflicto_version",
          details: JSON.stringify({
            por: { nombre: "Berta Canul Ek", tu: false },
            en: new Date(Date.now() - 120_000).toISOString(),
          }),
        },
      },
    });
    expect((await agregar(dice.cliente)).resultado).toMatchObject({
      ok: false,
      viejo: true,
      error: expect.stringMatching(
        /^Alguien cambió esto al mismo tiempo \(.*Canul · hace 2 min\)\./,
      ),
    });
    // La base la da por puesta si está en otro grupo o, en un intento nuevo, si ya estaba quitada con fecha.
    for (const claves of [[{ clave: PIEZA, quitada: true }], []]) {
      const c = clienteDe({ grupo_contrato_material: grupo(claves) });
      expect((await agregar(c.cliente)).resultado).toMatchObject({ ok: false, viejo: true });
    }
  });
});

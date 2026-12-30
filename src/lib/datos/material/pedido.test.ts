import { describe, expect, it, vi } from "vitest";
import { congelar } from "@/lib/dominio/guardado";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { CargaPedido } from "@/lib/material/pedido";
import {
  completarPedido,
  leerEstadosPorId,
  leerParaElPanel,
  marcarValeImpreso,
  quitarValeImpreso,
  valeConOtraPersona,
  noRequiere,
  pedirMaterialDeSolicitud,
} from "./pedido";

const ID = "3f0e8b6a-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
const CIRUGIA = "4f0e8b6a-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
const CARGA: CargaPedido = {
  opciones: [{ sistema_id: null, renglones: [{ tipo: "juego", juego_id: ID }] }],
  observaciones: null,
};

function cliente(pedido: object, alPedir: object = { data: null, error: null }) {
  const rpc = vi.fn(async (fn: string) =>
    fn === "pedido_material" ? { data: pedido, error: null } : alPedir,
  );
  const maybeSingle = async () => ({ data: { cirugia_id: CIRUGIA }, error: null });
  const from = () => ({ select: () => ({ eq: () => ({ maybeSingle }) }) });
  return { rpc, c: { from, schema: () => ({ rpc }) } as unknown as ClienteSupabase };
}

describe("el pedido que se armó en la solicitud de consulta externa", () => {
  it("cambia el nombre escrito por el pedido completo, con la versión leída", async () => {
    const { c, rpc } = cliente(
      { estado: "solicitado", en_texto: true, solicitud_id: ID, version: 1, opciones: [] },
      { data: { solicitud_id: ID, version: 2, folio: 7, estado: "solicitado" }, error: null },
    );
    const r = await pedirMaterialDeSolicitud(c, ID, CARGA, ID);
    expect(r.resultado).toEqual({ ok: true, valor: { cirugiaId: CIRUGIA } });
    expect(rpc).toHaveBeenLastCalledWith(
      "fn_pedir_material",
      expect.objectContaining({ p_cirugia: CIRUGIA, p_version: 1, p_clave: ID }),
    );
  });

  const COMO_SE_MANDO = {
    estado: "solicitado",
    solicitud_id: ID,
    version: 3,
    nombre: "Material a medida",
    solicitada_por: "Dra. Luna Ficticia",
    opciones: [{ id: ID, orden: 1, renglones: [{ tipo: "juego", juego_id: ID }] }],
  };
  it("si ya quedó como se mandó (se perdió la respuesta), contesta que quedó sin pedirlo otra vez", async () => {
    const { c, rpc } = cliente(COMO_SE_MANDO);
    expect((await pedirMaterialDeSolicitud(c, ID, CARGA, ID)).resultado.ok).toBe(true);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("si otra persona dejó otro pedido, no lo toca y no dice que quedó el mío", async () => {
    const otraPieza = { tipo: "pieza", clave: "060.725.6609", cantidad: 1 };
    const { c, rpc } = cliente({
      ...COMO_SE_MANDO,
      nombre: "DCS",
      opciones: [{ id: ID, orden: 1, renglones: [otraPieza] }],
    });
    const { resultado } = await pedirMaterialDeSolicitud(c, ID, CARGA, ID);
    expect(resultado).toEqual({
      ok: false,
      viejo: true,
      error:
        "Después, Dra. Luna Ficticia dejó otro pedido para esta cirugía («DCS») y es el que vale. El que armaste aquí no está guardado. Si hace falta, lo cambia la jefatura.",
    });
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("si solo cambiaron las observaciones, lo dice sin culpar a quien eligió el material", async () => {
    const { c } = cliente({
      ...COMO_SE_MANDO,
      observaciones: "Traer motor",
      puede_cambiar: true,
    });
    const { resultado } = await completarPedido(c, CIRUGIA, CARGA, ID);
    if (resultado.ok) throw new Error("dijo que quedó");
    expect(resultado.error).toContain("con otras observaciones: «Traer motor»");
    expect(resultado.error).toContain("cámbialo en la cirugía");
    expect(resultado.error).not.toContain("Luna");
  });

  it("si otra persona lo completa justo antes de guardar, también lo dice", async () => {
    let lecturas = 0;
    const rpc = vi.fn(async (fn: string) =>
      fn !== "pedido_material"
        ? { data: null, error: { code: "P0001", hint: "solo_jefatura", message: "Ya se pidió" } }
        : lecturas++
          ? { data: { ...COMO_SE_MANDO, observaciones: "Traer motor" }, error: null }
          : {
              data: { estado: "solicitado", en_texto: true, version: 1, opciones: [] },
              error: null,
            },
    );
    const c = { schema: () => ({ rpc }) } as unknown as ClienteSupabase;
    expect((await completarPedido(c, CIRUGIA, CARGA, ID)).resultado).toMatchObject({
      ok: false,
      viejo: true,
      error: expect.stringContaining("no están guardadas"),
    });
  });

  it("si la base lo rechaza, dice por qué", async () => {
    const { c } = cliente(
      { estado: "solicitado", en_texto: true, solicitud_id: ID, version: 1, opciones: [] },
      { data: null, error: { code: "22023", message: "Ese sistema ya no se puede pedir" } },
    );
    expect((await pedirMaterialDeSolicitud(c, ID, CARGA, ID)).resultado).toEqual({
      ok: false,
      error: "Ese sistema ya no se puede pedir.",
    });
  });
});

describe("el pedido que se armó en el formulario de urgencia", () => {
  it("lo pide para su cirugía; si se repite tras perder la respuesta, no pide otra vez", async () => {
    const primera = cliente(
      { estado: "solicitado", en_texto: true, solicitud_id: ID, version: 1, opciones: [] },
      { data: { solicitud_id: ID, version: 2, folio: 7, estado: "solicitado" }, error: null },
    );
    const r = await completarPedido(primera.c, CIRUGIA, CARGA, ID);
    expect(r).toMatchObject({ resultado: { ok: true }, refrescar: true });
    expect(primera.rpc).toHaveBeenLastCalledWith(
      "fn_pedir_material",
      expect.objectContaining({ p_cirugia: CIRUGIA, p_version: 1, p_clave: ID }),
    );
    const otra = cliente({
      estado: "solicitado",
      solicitud_id: ID,
      version: 2,
      opciones: [{ id: ID, orden: 1, renglones: [{ tipo: "juego", juego_id: ID }] }],
    });
    expect((await completarPedido(otra.c, CIRUGIA, CARGA, ID)).resultado.ok).toBe(true);
    expect(otra.rpc).not.toHaveBeenCalledWith("fn_pedir_material", expect.anything());
  });
});

describe("el material de una lista", () => {
  it("si no se puede leer, la lista sale sin él", async () => {
    const rpc = vi.fn(async () => ({ data: null, error: { code: "57014", message: "tarde" } }));
    const c = { schema: () => ({ rpc }) } as unknown as ClienteSupabase;
    expect((await leerEstadosPorId(c, { cirugias: [CIRUGIA] })).size).toBe(0);
  });
});

describe("«No requiere» y el vale impreso", () => {
  const con = (error: object | null) => {
    const rpc = vi.fn(async () => ({ data: {}, error }));
    return { rpc, c: { schema: () => ({ rpc }) } as unknown as ClienteSupabase };
  };
  it("si la base no deja quitar el pendiente, dice por qué", async () => {
    const { c, rpc } = con({ code: "P0001", hint: "estado", message: "El material ya se pidió" });
    expect(
      (await noRequiere(c, ID, congelar({ requiere_material: true }), CIRUGIA)).resultado,
    ).toEqual({
      ok: false,
      error: "El material ya se pidió.",
    });
    expect(rpc).toHaveBeenCalledWith("fn_material_no_requiere", {
      p_estancia: ID,
      p_visto: { requiere_material: true },
      p_clave: CIRUGIA,
    });
  });
  it("sin clave, o con un visto que no es de aquí, no llega a la base", async () => {
    const { c, rpc } = con(null);
    await noRequiere(c, ID, congelar({ requiere_material: null }), "x");
    await noRequiere(c, ID, congelar({}) as never, CIRUGIA);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("marcar el vale no refresca la ficha (su hoja sigue abierta)", async () => {
    const rpc = vi.fn(async () => ({
      data: { folio: 5, impreso_en: "2026-12-27T01:00:00Z", impresion: ID },
      error: null,
    }));
    const c = { schema: () => ({ rpc }) } as never;
    expect(await marcarValeImpreso(c, { cirugiaId: CIRUGIA }, ID)).toEqual({
      resultado: { ok: true, valor: { impreso: true, impresion: ID } },
      refrescar: false,
    });
    expect(rpc).toHaveBeenCalledWith("fn_marcar_vale_impreso", {
      p_cirugia: CIRUGIA,
      p_estancia: null,
      p_clave: ID,
    });
  });
  it("si la hoja lleva a otra persona no se anota: hay que imprimirla otra vez", async () => {
    const { c, rpc } = cliente(
      {},
      { data: null, error: { code: "PT409", hint: "conflicto_version" } },
    );
    const r = await marcarValeImpreso(c, { cirugiaId: CIRUGIA }, ID, null);
    expect(r).toMatchObject({ resultado: { ok: false, viejo: true }, refrescar: false });
    expect(rpc).toHaveBeenCalledWith(
      "fn_marcar_vale_impreso",
      expect.objectContaining({ p_visto: { persona: null } }),
    );
    await marcarValeImpreso(c, { cirugiaId: CIRUGIA }, ID, "x");
    expect(rpc).toHaveBeenCalledTimes(1);
  });
  it("dice si el vale que se ve ya sale con otra persona, y con quién", async () => {
    const responde = (solicita: object | null) =>
      ({
        schema: () => ({ rpc: async () => ({ data: { folio: 5, solicita }, error: null }) }),
      }) as never;
    const ver = async (solicita: object | null, papel: string | null) =>
      (await valeConOtraPersona(responde(solicita), { cirugiaId: CIRUGIA }, papel)).resultado;
    const sale = { persona: ID, nombre: "Base Uno" };
    expect(await ver(sale, ID)).toEqual({ ok: true, valor: null });
    expect(await ver(sale, CIRUGIA)).toEqual({ ok: true, valor: { ahora: "Base Uno" } });
    expect(await ver({ persona: null }, null)).toEqual({ ok: true, valor: null });
    expect(await ver({ persona: null }, ID)).toEqual({ ok: true, valor: { ahora: "" } });
  });
  it("quitar una impresión dice cómo quedó, o que ya no estaba", async () => {
    const responde = (data: unknown) =>
      ({ schema: () => ({ rpc: async () => ({ data, error: null }) }) }) as never;
    const valor = async (data: unknown) => (await quitarValeImpreso(responde(data), ID)).resultado;
    expect(await valor({ quitada: true, impreso_en: null, impresion: null })).toEqual({
      ok: true,
      valor: { impreso: false, impresion: null },
    });
    expect(
      await valor({ quitada: true, impreso_en: "2026-12-27T01:00:00Z", impresion: CIRUGIA }),
    ).toEqual({ ok: true, valor: { impreso: true, impresion: CIRUGIA } });
    expect(await valor({ quitada: false })).toEqual({ ok: true, valor: null });
    expect((await quitarValeImpreso(responde(null), "x")).resultado.ok).toBe(false);
  });
});

describe("lo que el panel lee al abrirse", () => {
  const sistema = { id: ID, nombre: "DHS", region: "cadera", activo: true, renglones: [] };
  const con = (falla: string | null, cae = false) => {
    let enCurso = 0;
    let aLaPar = 0;
    const rpc = vi.fn(async (fn: string) => {
      aLaPar = Math.max(aLaPar, ++enCurso);
      await Promise.resolve();
      enCurso--;
      if (fn === falla) {
        if (cae) throw new Error("sin red");
        return { data: null, error: { code: "57014", message: "tarde" } };
      }
      return { data: fn.startsWith("sistema") ? [sistema] : [], error: null };
    });
    const c = { schema: () => ({ rpc }) } as unknown as ClienteSupabase;
    return { rpc, c, aLaPar: () => aLaPar };
  };
  const leer = async (c: ClienteSupabase, jefatura = true) => {
    const { resultado } = await leerParaElPanel(c, { dia: null, jefatura, sistemas: [ID] });
    if (!resultado.ok) throw new Error(resultado.error);
    return resultado.valor;
  };

  it("todo a la par; quién trae cada cosa, solo para la jefatura", async () => {
    const jefe = con(null);
    const v = await leer(jefe.c);
    expect(v.sistemas).toMatchObject({ ok: true, valor: [{ nombre: "DHS" }] });
    expect(v.quienTrae).toEqual({ sistemas: {} });
    expect(v.detalles).toMatchObject([{ id: ID }]);
    expect(jefe.aLaPar()).toBe(3);
    const medico = con(null);
    expect((await leer(medico.c, false)).quienTrae).toBeNull();
    expect(medico.rpc).not.toHaveBeenCalledWith("reparto_sistemas_material", expect.anything());
  });

  it.each([true, false])("si una parte falla, las demás llegan (sin red: %s)", async (cae) => {
    const sinReparto = await leer(con("reparto_sistemas_material", cae).c);
    expect(sinReparto).toMatchObject({ sistemas: { ok: true }, quienTrae: null });
    expect(sinReparto.detalles).toHaveLength(1);
    const sinDetalle = await leer(con("sistema_material", cae).c);
    expect(sinDetalle).toMatchObject({ sistemas: { ok: true }, detalles: [] });
    const sinLista = await leer(con("sistemas_material", cae).c);
    expect(sinLista).toMatchObject({
      sistemas: { ok: false, error: "No se pudieron leer los sistemas." },
      quienTrae: { sistemas: {} },
    });
  });

  it("no lee más sistemas que las opciones que caben", async () => {
    const { c, rpc } = con(null);
    const r = await leerParaElPanel(c, {
      dia: null,
      jefatura: false,
      sistemas: [ID, ID, ID, ID],
    });
    expect(r.resultado.ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });
});

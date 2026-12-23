import { describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { CargaPedido } from "@/lib/material/pedido";
import {
  completarPedido,
  leerEstadosPorId,
  marcarValeImpreso,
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

  it("si ya quedó completo (se perdió la respuesta, u otro lo terminó), no lo pisa", async () => {
    const { c, rpc } = cliente({
      estado: "solicitado",
      solicitud_id: ID,
      version: 3,
      opciones: [{ id: ID, orden: 1, nombre: "DHS", estado: "pendiente" }],
    });
    expect((await pedirMaterialDeSolicitud(c, ID, CARGA, ID)).resultado.ok).toBe(true);
    expect(rpc).toHaveBeenCalledTimes(1);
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
      opciones: [{ id: ID, orden: 1, nombre: "DHS", estado: "pendiente" }],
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
    expect((await noRequiere(c, ID)).resultado).toEqual({
      ok: false,
      error: "El material ya se pidió.",
    });
    expect(rpc).toHaveBeenCalledWith("fn_material_no_requiere", { p_estancia: ID });
  });
  it("marcar el vale no refresca la ficha (su hoja sigue abierta)", async () => {
    const { c, rpc } = con(null);
    expect(await marcarValeImpreso(c, { cirugiaId: CIRUGIA })).toEqual({
      resultado: { ok: true, valor: undefined },
      refrescar: false,
    });
    expect(rpc).toHaveBeenCalledWith("fn_marcar_vale_impreso", {
      p_cirugia: CIRUGIA,
      p_estancia: null,
    });
  });
});

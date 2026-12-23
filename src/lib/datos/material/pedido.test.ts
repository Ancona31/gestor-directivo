import { describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { CargaPedido } from "@/lib/material/pedido";
import { pedirMaterialDeSolicitud } from "./pedido";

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

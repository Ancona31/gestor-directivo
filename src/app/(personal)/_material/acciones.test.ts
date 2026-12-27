import { beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
const rpc = vi.fn();
const cliente = { schema: () => ({ rpc }) };
vi.mock("next/cache", () => ({ refresh: () => refresh() }));
vi.mock("@/lib/datos/censo/exigir-captura", () => ({
  capturaConNombre: async () => ({ cliente }),
}));
vi.mock("@/lib/datos/servidor", () => ({ clienteServidor: async () => cliente }));
vi.mock("@/lib/datos/jefatura/comun", async (original) => ({
  ...(await original<object>()),
  comprobarJefe: async () => ({ cliente }),
}));

import { congelar } from "@/lib/dominio/guardado";
import { marcarOpcion, noRequiereMaterial, pedirMaterial } from "./acciones";

const ID = "3f0e8b6a-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
const CARGA = { opciones: [], observaciones: null };
const escrituras = [
  ["pedir", () => pedirMaterial({ cirugiaId: ID }, CARGA, 1, ID)],
  ["«No requiere»", () => noRequiereMaterial(ID, congelar({ requiere_material: null }), ID)],
  ["marcar a mano", () => marcarOpcion(ID, "confirmada", 1)],
] as const;

/** La pantalla completa se relee una vez, después y por detrás (`useReleerPantalla`), no aquí. */
it("con lo visto, el choque del pedido y de la marca llega entero y nada se refresca", async () => {
  vi.clearAllMocks();
  const datos = [{ dato: "opciones", ahora: [], por: null, en: null }];
  rpc.mockResolvedValue({
    data: null,
    error: { code: "PT409", hint: "dato_cambio", details: JSON.stringify({ datos }) },
  });
  const visto = congelar({ opciones: [], observaciones: null, confirmadas: [] });
  const r = await pedirMaterial({ cirugiaId: ID }, CARGA, 1, ID, visto);
  expect(r).toMatchObject({ ok: false, choque: { tipo: "cambio", datos } });
  expect(rpc).toHaveBeenLastCalledWith(
    "fn_pedir_material",
    expect.objectContaining({ p_visto: visto }),
  );
  expect(await marcarOpcion(ID, "confirmada", 1, congelar({ [ID]: null }), ID)).toMatchObject({
    choque: { tipo: "cambio" },
  });
  expect(refresh).not.toHaveBeenCalled();
});

describe("las acciones de Material confirman en cuanto escribe la base", () => {
  beforeEach(() => vi.clearAllMocks());

  it.each(escrituras)("%s: guardado, sin refrescar la pantalla", async (_, escribir) => {
    rpc.mockResolvedValue({
      data: { solicitud_id: ID, version: 2, folio: 7, estado: "solicitado" },
      error: null,
    });
    expect((await escribir()).ok).toBe(true);
    expect(refresh).not.toHaveBeenCalled();
  });

  it.each(escrituras)("%s: si alguien lo cambió antes, trae lo vigente", async (_, escribir) => {
    rpc.mockResolvedValue({ data: null, error: { code: "PT409", message: "conflicto" } });
    expect(await escribir()).toEqual({
      ok: false,
      error: "Alguien cambió este pedido. Vuelve a abrirlo.",
      viejo: true,
    });
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("«No requiere»: si otra persona contestó que sí, llega el choque y nada se refresca", async () => {
    const datos = [{ dato: "requiere_material", ahora: true, por: null, en: null }];
    rpc.mockResolvedValue({
      data: null,
      error: { code: "PT409", hint: "dato_cambio", details: JSON.stringify({ datos }) },
    });
    const r = await noRequiereMaterial(ID, congelar({ requiere_material: null }), ID);
    expect(r).toMatchObject({ ok: false, choque: { tipo: "cambio", datos } });
    expect(refresh).not.toHaveBeenCalled();
  });
});

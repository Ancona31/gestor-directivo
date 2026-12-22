import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("@/lib/datos/servidor", () => ({
  clienteServidor: async () => ({ schema: () => ({ rpc }) }),
}));

const { completarCodigoAccion, marcarMaterialAccion, pedirMaterialAccion, puedoProgramarAccion } =
  await import("./programar");

const ID = "00000000-0000-0000-0000-000000000001";
const CLAVE = "00000000-0000-0000-0000-000000000003";

beforeEach(() => rpc.mockReset());

describe("completar el código", () => {
  it("1138: completar el código de una ya programada", async () => {
    expect((await completarCodigoAccion(ID, {})).ok).toBe(false);
    expect(
      (await completarCodigoAccion("x", { operacion: { codigo: "81.52", complemento: "Bipolar" } }))
        .ok,
    ).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
    rpc.mockResolvedValueOnce({ data: { cirugia_id: ID, cambio: true }, error: null });
    expect(
      await completarCodigoAccion(ID, {
        operacion: { codigo: "81.52", complemento: " Bipolar  izquierda" },
      }),
    ).toEqual({ ok: true, cambio: true, avisos: [] });
    expect(rpc).toHaveBeenCalledWith("fn_completar_codigo", {
      p_cirugia: ID,
      p_procedimiento_cie9: "81.52",
      p_procedimiento_texto: "Bipolar izquierda",
      p_diagnostico_cie10: null,
      p_diagnostico_texto: null,
    });
  });
});

describe("material", () => {
  it("marcar el material", async () => {
    rpc.mockResolvedValue({ data: { estado: "confirmado" }, error: null });
    expect(await marcarMaterialAccion({ cirugiaId: ID }, "confirmado")).toEqual({
      ok: true,
      estado: "confirmado",
      avisos: [],
    });
    expect(rpc).toHaveBeenLastCalledWith("fn_marcar_material", {
      p_cirugia: ID,
      p_estancia: null,
      p_estado: "confirmado",
    });
    expect((await marcarMaterialAccion({ estanciaId: ID }, "no_hay" as "confirmado")).ok).toBe(
      false,
    );
  });
});

describe("pedir el material al programar (0980)", () => {
  it("valida antes de ir a la base y manda solo estancia, texto y clave", async () => {
    expect((await pedirMaterialAccion("de-otra-unidad", "DHS", CLAVE)).ok).toBe(false);
    expect((await pedirMaterialAccion(ID, "DHS", "x")).ok).toBe(false);
    expect((await pedirMaterialAccion(ID, "x".repeat(201), CLAVE)).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
    rpc.mockResolvedValueOnce({
      data: { solicitud_id: ID, nombre: "DHS 135°", estado: "solicitado" },
      error: null,
    });
    expect(await pedirMaterialAccion(ID, "  DHS   135° ", CLAVE)).toEqual({
      ok: true,
      solicitudId: ID,
      nombre: "DHS 135°",
      estado: "solicitado",
      avisos: [],
    });
    expect(rpc).toHaveBeenLastCalledWith("fn_pedir_material_simple", {
      p_estancia: ID,
      p_material: "DHS 135°",
      p_clave: CLAVE,
    });
  });

  it("dice en llano que solo el jefe y su suplente lo piden", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: "42501", message: "x" } });
    const r = await pedirMaterialAccion(ID, "", CLAVE);
    expect(r).toMatchObject({ ok: false, codigo: "sin_permiso" });
  });

  it("puedoProgramarAccion: solo el rol (es_jefe); si no se sabe, null", async () => {
    rpc.mockResolvedValueOnce({ data: true, error: null });
    expect(await puedoProgramarAccion()).toBe(true);
    expect(rpc).toHaveBeenLastCalledWith("es_jefe");
    rpc.mockResolvedValueOnce({ data: false, error: null });
    expect(await puedoProgramarAccion()).toBe(false);
    rpc.mockResolvedValueOnce({ data: null, error: { code: "42501", message: "x" } });
    expect(await puedoProgramarAccion()).toBeNull();
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import {
  anularCierre,
  cambiarDestino,
  cerrarCirugia,
  decidirResultado,
  noRealizada,
  prepararResultado,
} from "./cierre-operaciones";
import { pedirMaterial } from "./programar";

// Los casos de uso corren con el cliente que se les pase: sin Next, sin cookies.
const rpc = vi.fn();
const cliente = { schema: () => ({ rpc }) } as unknown as ClienteSupabase;

const ID = "00000000-0000-0000-0000-000000000001";
const SALA = "00000000-0000-0000-0000-000000000002";
const CLAVE = "00000000-0000-0000-0000-000000000003";

beforeEach(() => rpc.mockReset());

describe("casos de uso de Quirófano con un cliente recibido", () => {
  it("validan la forma antes de ir a la base", async () => {
    expect(await noRealizada(cliente, "x", {} as never, "mano", CLAVE)).toMatchObject({
      ok: false,
      mensaje: "Revisa los datos.",
    });
    expect(await pedirMaterial(cliente, "x", "DHS", CLAVE)).toMatchObject({
      ok: false,
      codigo: "datos",
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("cerrar llama a la base sin unidad ni servicio y traduce la respuesta", async () => {
    rpc.mockResolvedValueOnce({ data: { tardio: true, material: 2, sale: "alta" }, error: null });
    const r = await cerrarCirugia(cliente, ID, { material: [] } as never, "qr", CLAVE);
    expect(rpc).toHaveBeenCalledWith("fn_cerrar_cirugia", {
      p_cirugia: ID,
      p_datos: { material: [] },
      p_via: "qr",
      p_clave: CLAVE,
    });
    expect(r).toEqual({
      ok: true,
      tardio: true,
      rxControl: false,
      hbControl: false,
      material: 2,
      sale: "alta",
      saleMotivo: null,
      destino: null,
      ingreso: null,
    });
  });

  it("el cierre tardío de consulta externa no va a la base sin decir a dónde va", async () => {
    const datos = { material: [], destino: null } as never;
    expect(await cerrarCirugia(cliente, ID, datos, "mano", CLAVE)).toMatchObject({
      ok: false,
      campo: "destino",
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("cambiar el destino manda solo lo que haga falta", async () => {
    rpc.mockResolvedValue({ data: { destino: "interna", ingreso: "creado" }, error: null });
    expect(await cambiarDestino(cliente, ID, { destino: "interna" })).toEqual({
      ok: true,
      destino: "interna",
      ingreso: "creado",
    });
    expect(rpc).toHaveBeenLastCalledWith("fn_destino_tras_cirugia", {
      p_cirugia: ID,
      p_destino: "interna",
    });
    await cambiarDestino(cliente, ID, { destino: "interna", complemento: "Grado 4 derecha" });
    expect(rpc).toHaveBeenLastCalledWith("fn_destino_tras_cirugia", {
      p_cirugia: ID,
      p_destino: "interna",
      p_complemento: "Grado 4 derecha",
    });
    rpc.mockClear();
    // Un complemento largo no se recorta: se dice.
    expect(
      await cambiarDestino(cliente, ID, { destino: "interna", complemento: "a".repeat(301) }),
    ).toMatchObject({ ok: false, campo: "complemento" });
    expect(await cambiarDestino(cliente, ID, { destino: "otro" as never })).toMatchObject({
      ok: false,
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("anular pide motivo y dice quién puede", async () => {
    expect(await anularCierre(cliente, ID, "  ")).toMatchObject({ ok: false, campo: "motivo" });
    expect(rpc).not.toHaveBeenCalled();
    rpc.mockResolvedValueOnce({ data: null, error: { code: "42501", message: "x" } });
    expect(await anularCierre(cliente, ID, "Por error")).toMatchObject({
      ok: false,
      mensaje: "Solo el jefe o su suplente anulan un cierre.",
    });
    rpc.mockResolvedValueOnce({ data: { ingreso_retirado: true }, error: null });
    expect(await anularCierre(cliente, ID, " Por error ")).toEqual({
      ok: true,
      ingresoRetirado: true,
    });
    expect(rpc).toHaveBeenLastCalledWith("fn_anular_cierre", {
      p_cirugia: ID,
      p_motivo: "Por error",
    });
  });

  it("traduce el error de la base", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: "42501", message: "x" } });
    expect(await cerrarCirugia(cliente, ID, { material: [] } as never, "mano", CLAVE)).toEqual({
      ok: false,
      mensaje: "Solo el personal del servicio registra cómo terminó una cirugía.",
      campo: null,
    });
  });
});

describe("resultado posquirúrgico del cierre (1129)", () => {
  it("prepara el estudio de la cirugía y lo decide, sin unidad ni servicio", async () => {
    rpc.mockResolvedValueOnce({
      data: { pendiente_id: SALA, estado: "abierto", estancia_id: CLAVE, cirugia_id: ID },
      error: null,
    });
    expect(await prepararResultado(cliente, ID)).toEqual({
      ok: true,
      pendienteId: SALA,
      estanciaId: CLAVE,
    });
    expect(rpc).toHaveBeenLastCalledWith("fn_preparar_estudio_de_imagen", {
      p_tipo: "rx_control",
      p_cirugia: ID,
    });
    rpc.mockResolvedValueOnce({
      data: { pendiente_id: SALA, estado: "resuelto", nota: "Con foto: Rx AP" },
      error: null,
    });
    expect(await decidirResultado(cliente, SALA, "fotos")).toEqual({
      ok: true,
      estado: "resuelto",
      nota: "Con foto: Rx AP",
    });
    expect(rpc).toHaveBeenLastCalledWith("fn_cerrar_estudio_de_imagen", {
      p_pendiente: SALA,
      p_decision: "fotos",
    });
  });

  it("valida la forma y traduce el error de la base", async () => {
    expect(await prepararResultado(cliente, "x")).toMatchObject({ ok: false });
    expect(await decidirResultado(cliente, SALA, "sin_estudio" as never)).toMatchObject({
      ok: false,
    });
    expect(rpc).not.toHaveBeenCalled();
    rpc.mockResolvedValueOnce({
      data: null,
      error: { code: "P0001", message: "Falta la foto del estudio.", hint: "sin_fotos" },
    });
    expect(await decidirResultado(cliente, SALA, "fotos")).toMatchObject({
      ok: false,
      mensaje: "Falta la foto del estudio.",
    });
  });
});

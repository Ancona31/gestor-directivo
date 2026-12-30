import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import {
  anularCierre,
  cambiarDestino,
  cerrarCirugia,
  comoSale,
  decidirResultado,
  deshacerSuspendidaOperada,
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

  it("«Deshacer» de la suspendida que se cerró sola (1525): qué pasó con su material", async () => {
    expect(await deshacerSuspendidaOperada(cliente, "x")).toMatchObject({ ok: false });
    expect(rpc).not.toHaveBeenCalled();
    for (const [de, a] of [
      ["igual", "regreso"],
      ["solicitado", "regreso"],
      ["otro", "otro"],
      [null, null],
    ] as const) {
      rpc.mockResolvedValue({
        data: { cirugia_id: ID, material: de, repetido: false },
        error: null,
      });
      expect(await deshacerSuspendidaOperada(cliente, ID)).toEqual({ ok: true, material: a });
    }
    expect(rpc.mock.lastCall).toEqual(["fn_deshacer_suspendida_operada", { p_cirugia: ID }]);
    const mensaje = "El paciente ya egresó: esa cirugía ya no se reprograma";
    rpc.mockResolvedValue({
      data: null,
      error: { code: "P0001", message: mensaje, hint: "paciente_egresado" },
    });
    expect(await deshacerSuspendidaOperada(cliente, ID)).toMatchObject({ ok: false, mensaje });
  });

  it("suspender manda los estudios que faltan, solo si se marcaron", async () => {
    rpc.mockResolvedValue({ data: { causa_texto: "x" }, error: null });
    const d = {
      tipo: "suspendida",
      causa: "falta_insumos",
      detalle: null,
      queFalta: null,
    } as const;
    await noRealizada(cliente, ID, { ...d, faltan: ["vpa", "laboratorios"] }, "mano", CLAVE);
    expect(rpc.mock.lastCall?.[1]).toMatchObject({ p_faltan: ["laboratorios", "vpa"] });
    await noRealizada(cliente, ID, { ...d, faltan: [] }, "mano", CLAVE);
    expect(rpc.mock.lastCall?.[1]).not.toHaveProperty("p_faltan");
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
      suspendida: null,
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

  describe("«¿Cómo sale?» de una ya cerrada", () => {
    const alta = { sale: "alta", razon: null, razonTexto: "" } as const;
    const quedo = (x: object) => ({ data: { motivo: null, otra: null, ...x }, error: null });
    // Con lectura de la cirugía, que solo hace falta para el detalle de la complicación.
    const conCirugia = (leida: object) => {
      const maybeSingle = vi.fn().mockResolvedValue({ error: null, ...leida });
      const from = vi.fn(() => ({ select: () => ({ eq: () => ({ maybeSingle }) }) }));
      return { from, cliente: { from, schema: () => ({ rpc }) } as unknown as ClienteSupabase };
    };

    it("un solo viaje: la base mira y guarda, sin leer antes si ya hay salida", async () => {
      rpc.mockResolvedValueOnce(quedo({ salida: "alta", repetido: false }));
      // El cliente de estas pruebas no sabe leer tablas: si leyera, fallaría.
      expect(await comoSale(cliente, ID, alta)).toEqual({
        ok: true,
        sale: "alta",
        motivo: null,
        otra: null,
      });
      expect(rpc.mock.calls).toEqual([["fn_como_sale", { p_cirugia: ID, p_salida: "alta" }]]);
    });

    it("si otra persona ya dijo lo mismo, o es un reintento: listo", async () => {
      rpc.mockResolvedValueOnce(quedo({ salida: "alta", repetido: true }));
      expect(await comoSale(cliente, ID, alta)).toMatchObject({
        ok: true,
        sale: "alta",
        otra: null,
      });
    });

    it("si otra persona ya dijo otra cosa: lo que quedó, quién y cuándo, no lo mandado", async () => {
      const otra = {
        por: { nombre: "Ana Ficticia", tipo: "medico_base", grado: null, tu: false },
        en: "2026-12-26T16:42:00Z",
      };
      rpc.mockResolvedValueOnce(
        quedo({ salida: "en_evolucion", motivo: "Se agravó", repetido: false, otra }),
      );
      expect(await comoSale(cliente, ID, alta)).toEqual({
        ok: true,
        sale: "en_evolucion",
        motivo: "Se agravó",
        otra,
      });
    });

    it("la complicación lleva la que se anotó al cerrar", async () => {
      const x = { sale: "en_evolucion", razon: "complicacion", razonTexto: "" } as const;
      const c = conCirugia({ data: { complicaciones: true, complicaciones_texto: "Sangrado" } });
      const motivo = "Complicación posquirúrgica: Sangrado";
      rpc.mockResolvedValueOnce(quedo({ salida: "en_evolucion", motivo }));
      expect(await comoSale(c.cliente, ID, x)).toMatchObject({ ok: true, motivo });
      expect(rpc).toHaveBeenCalledWith("fn_como_sale", {
        p_cirugia: ID,
        p_salida: "en_evolucion",
        p_motivo: motivo,
      });
      rpc.mockClear();
      const mala = conCirugia({ data: null, error: { code: "XX000", message: "x" } });
      expect(await comoSale(mala.cliente, ID, x)).toMatchObject({ ok: false });
      expect(rpc).not.toHaveBeenCalled();
    });

    it("lo que falta se dice sin ir a la base; lo que ella rechaza, con su texto", async () => {
      const ev = { sale: "en_evolucion", razon: null, razonTexto: "" } as const;
      expect(await comoSale(cliente, ID, ev)).toMatchObject({ ok: false, campo: "razon" });
      expect(rpc).not.toHaveBeenCalled();
      const rechazo = async (code: string, message: string) => {
        rpc.mockResolvedValueOnce({ data: null, error: { code, message } });
        const r = await comoSale(cliente, ID, alta);
        return r.ok ? "" : r.mensaje;
      };
      expect(await rechazo("P0001", "Esta cirugía no espera cómo sale.")).toBe(
        "Esta cirugía no espera cómo sale.",
      );
      expect(await rechazo("P0002", "Cirugía no encontrada")).toBe(
        "Esa cirugía ya no está. Vuelve a cargar.",
      );
      expect(await rechazo("PT409", "x")).toBe(
        "Alguien la cambió mientras tanto. Vuelve a cargar.",
      );
    });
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

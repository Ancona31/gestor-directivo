import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("@/lib/datos/servidor", () => ({
  clienteServidor: async () => ({ schema: () => ({ rpc }) }),
}));

const {
  completarCodigoAccion,
  deshacerAccion,
  desprogramarAccion,
  marcarMaterialAccion,
  moverAccion,
  ordenarColaAccion,
  pedirMaterialAccion,
  programarAccion,
  puedoProgramarAccion,
} = await import("./programar");

const ID = "00000000-0000-0000-0000-000000000001";
const SALA = "00000000-0000-0000-0000-000000000002";
const CLAVE = "00000000-0000-0000-0000-000000000003";
const INSTANTE = "2026-12-15T14:00:00+00:00";

beforeEach(() => rpc.mockReset());

describe("programar (0902)", () => {
  it("valida antes de ir a la base: lugar, paciente, duración y sangre", async () => {
    const base = {
      salaId: SALA,
      fecha: "2026-12-15",
      inicioMin: 480,
      duracionMin: 90,
      clave: CLAVE,
    };
    expect((await programarAccion({ ...base })).ok).toBe(false);
    expect((await programarAccion({ ...base, estanciaId: ID, cirugiaId: ID })).ok).toBe(false);
    expect((await programarAccion({ ...base, estanciaId: ID, duracionMin: 0 })).ok).toBe(false);
    expect((await programarAccion({ ...base, estanciaId: ID, fecha: "15/12/2026" })).ok).toBe(
      false,
    );
    expect((await programarAccion({ ...base, estanciaId: ID, inicioMin: 3000 })).ok).toBe(false);
    expect(
      (await programarAccion({ ...base, estanciaId: ID, sangre: { paquetes: 2, tipo: "Z+" } })).ok,
    ).toBe(false);
    expect((await programarAccion({ ...base, estanciaId: "unidad-de-otro" })).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("vuelve instante el lugar en la base y manda el resto sin unidad ni servicio", async () => {
    rpc.mockResolvedValueOnce({ data: INSTANTE, error: null }).mockResolvedValueOnce({
      data: {
        programacion_id: ID,
        nombre: { texto: "15 de diciembre, turno matutino, primera hora" },
        avisos: [
          { clave: "cirujano_ausente", texto: "Dr. Uno tiene vacaciones ese día." },
          { x: 1 },
        ],
      },
      error: null,
    });
    const r = await programarAccion({
      salaId: SALA,
      fecha: "2026-12-15",
      inicioMin: 480,
      duracionMin: 120,
      estanciaId: ID,
      cirujanoId: null,
      sangre: { paquetes: 2, tipo: "O-" },
      notas: "  Arco en C ",
      sinProtocolo: true,
      clave: CLAVE,
    });
    expect(rpc).toHaveBeenNthCalledWith(1, "instante_quirofano", {
      p_fecha: "2026-12-15",
      p_minuto: 480,
    });
    expect(rpc).toHaveBeenNthCalledWith(2, "fn_programar", {
      p_cirugia: null,
      p_estancia: ID,
      p_sala: SALA,
      p_inicio: INSTANTE,
      p_duracion_min: 120,
      p_cirujano: null,
      p_sangre: { paquetes: 2, tipo: "O-" },
      p_notas: "Arco en C",
      p_sin_protocolo: true,
      p_clave: CLAVE,
    });
    expect(r).toEqual({
      ok: true,
      programacionId: ID,
      nombre: "15 de diciembre, turno matutino, primera hora",
      avisos: [{ clave: "cirujano_ausente", texto: "Dr. Uno tiene vacaciones ese día." }],
    });
  });

  it("1138: manda el código y el complemento que pidió la hoja (y nada si no los hay)", async () => {
    const base = {
      salaId: SALA,
      fecha: "2026-12-15",
      inicioMin: 480,
      duracionMin: 60,
      estanciaId: ID,
      clave: CLAVE,
    };
    // La cortesía antes de la base: sin forma de código o con complemento que no sirve.
    for (const malo of [
      { operacion: { codigo: "cadera", complemento: "Bipolar derecha" } },
      { operacion: { codigo: "81.52", complemento: "  " } },
      { diagnostico: { codigo: "S72.0", complemento: "ab" } },
    ])
      expect((await programarAccion({ ...base, ...malo })).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
    rpc
      .mockResolvedValueOnce({ data: INSTANTE, error: null })
      .mockResolvedValueOnce({ data: { programacion_id: ID, avisos: [] }, error: null });
    await programarAccion({
      ...base,
      operacion: { codigo: " 81.52 ", complemento: "  Bipolar   derecha " },
      diagnostico: { codigo: "S72.0", complemento: "Subcapital derecha" },
    });
    expect(rpc).toHaveBeenNthCalledWith(
      2,
      "fn_programar",
      expect.objectContaining({
        p_procedimiento_cie9: "81.52",
        p_procedimiento_texto: "Bipolar derecha",
        p_diagnostico_cie10: "S72.0",
        p_diagnostico_texto: "Subcapital derecha",
      }),
    );
    // Lo que manda la base al faltar el código llega en llano.
    rpc.mockResolvedValueOnce({ data: INSTANTE, error: null }).mockResolvedValueOnce({
      data: null,
      error: {
        code: "22023",
        message: "Falta la operación: búscala en el catálogo CIE-9 y escribe su complemento",
        hint: "procedimiento",
      },
    });
    expect(await programarAccion(base)).toEqual({
      ok: false,
      mensaje: "Falta la operación: búscala en el catálogo CIE-9 y escribe su complemento",
      codigo: "datos",
    });
  });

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

  it("los errores de la base llegan en llano (sin el detalle de Postgres)", async () => {
    for (const [error, mensaje, codigo] of [
      [
        { code: "P0001", message: "No alcanza el tiempo quirúrgico para esta cirugía" },
        "No alcanza el tiempo quirúrgico para esta cirugía",
        "regla",
      ],
      [{ code: "P0001", message: "Falta pedir el material" }, "Falta pedir el material", "regla"],
      [
        { code: "42501", message: "Solo el jefe del servicio y su suplente programan" },
        "Solo el jefe del servicio y su suplente programan y mueven cirugías.",
        "sin_permiso",
      ],
      [
        { code: "P0002", message: "Sala no encontrada" },
        "Ya no está. Vuelve a cargar.",
        "no_existe",
      ],
      [{ code: "XX000", message: "algo interno" }, "No se pudo. Vuelve a intentarlo.", null],
    ] as const) {
      rpc
        .mockResolvedValueOnce({ data: INSTANTE, error: null })
        .mockResolvedValueOnce({ data: null, error });
      expect(
        await programarAccion({
          salaId: SALA,
          fecha: "2026-12-15",
          inicioMin: 480,
          duracionMin: 60,
          cirugiaId: ID,
          clave: CLAVE,
        }),
      ).toEqual({ ok: false, mensaje, codigo });
    }
  });
});

describe("mover, deshacer, desprogramar, cola y material", () => {
  it("mover: instante y versión; devuelve el lote para «Deshacer»", async () => {
    rpc
      .mockResolvedValueOnce({ data: INSTANTE, error: null })
      .mockResolvedValueOnce({ data: { lote: CLAVE, avisos: [] }, error: null });
    expect(
      await moverAccion(ID, { salaId: SALA, fecha: "2026-12-16", inicioMin: 1500 }, 4),
    ).toEqual({
      ok: true,
      lote: CLAVE,
      avisos: [],
    });
    expect(rpc).toHaveBeenNthCalledWith(1, "instante_quirofano", {
      p_fecha: "2026-12-16",
      p_minuto: 1500,
    });
    expect(rpc).toHaveBeenNthCalledWith(2, "fn_mover_programacion", {
      p_programacion: ID,
      p_sala: SALA,
      p_inicio: INSTANTE,
      p_version: 4,
    });
  });

  it("deshacer pasados 10 minutos: el mensaje de la base", async () => {
    rpc.mockResolvedValueOnce({
      data: null,
      error: { code: "42501", message: "Pasaron más de 10 minutos: pídele al jefe que la regrese" },
    });
    expect(await deshacerAccion(CLAVE)).toEqual({
      ok: false,
      mensaje: "Pasaron más de 10 minutos: pídele al jefe que la regrese",
      codigo: "sin_permiso",
    });
    expect((await deshacerAccion("no-es-id")).ok).toBe(false);
  });

  it("desprogramar, ordenar la cola y marcar el material", async () => {
    rpc.mockResolvedValue({ data: { estado: "confirmado" }, error: null });
    expect((await desprogramarAccion(ID, "  Pidió otra fecha ")).ok).toBe(true);
    expect(rpc).toHaveBeenLastCalledWith("fn_desprogramar", {
      p_programacion: ID,
      p_motivo: "Pidió otra fecha",
    });
    expect((await ordenarColaAccion("piso", [ID, SALA])).ok).toBe(true);
    expect(rpc).toHaveBeenLastCalledWith("fn_ordenar_cola", { p_cola: "piso", p_ids: [ID, SALA] });
    expect((await ordenarColaAccion("piso", [ID, ID])).ok).toBe(false);
    expect((await ordenarColaAccion("quirofano" as "piso", [])).ok).toBe(false);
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

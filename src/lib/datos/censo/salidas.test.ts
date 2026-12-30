import { describe, expect, it } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { congelar } from "@/lib/dominio/guardado";
import {
  actualizarHoyCaso,
  altaDemoradaCaso,
  cambiarCamaCaso,
  deshacerEgresoCaso,
  egresarCaso,
  otroServicioCaso,
  guardarSalidaCaso,
  iniciarProtocoloCaso,
  responderCirugiaCaso,
  tercerNivelCaso,
  volverAEstadoCaso,
} from "./salidas";

const ESTANCIA = "11111111-1111-4111-8111-111111111111";
const CLAVE = "22222222-2222-4222-8222-222222222222";

type Respuesta = {
  data: unknown;
  error: { code: string; message: string; hint?: string; details?: string } | null;
};

/** Cliente falso: anota cada función de la base que se llama y responde lo que se le diga. */
function clienteFalso(
  respuestas: Record<string, Respuesta | Respuesta[]>,
  sesion: object | null = SESION,
) {
  const llamadas: { nombre: string; args: unknown }[] = [];
  const cliente = {
    auth: { getClaims: async () => ({ data: { claims: { sub: "u", is_anonymous: true } } }) },
    schema: () => ({
      rpc: async (nombre: string, args: unknown) => {
        if (nombre === "sesion_con_zona") return { data: sesion && [{ sesion }], error: null };
        llamadas.push({ nombre, args });
        const r = respuestas[nombre] ?? { data: null, error: null };
        // En lista: una por llamada.
        return Array.isArray(r) ? r.shift() : r;
      },
    }),
  } as unknown as ClienteSupabase;
  return { cliente, llamadas, nombres: () => llamadas.map((l) => l.nombre) };
}

const SESION = { id: "d", ambito: "personal", servicio_id: "s", personal_declarado_id: "r" };
const CIERRE = { data: { cerrados: 2, estado: "listo_para_alta" }, error: null };
const EGRESO = {
  data: {
    egresado: true,
    repetido: false,
    estado: "egresado",
    pendientes_cerrados: 0,
    egreso_en: null,
    registrado_despues: false,
  },
  error: null,
};
const REGLA = { data: null, error: { code: "P0001", message: "Tiene pendientes abiertos." } };
const PLAN = {
  tipo: "alta_voluntaria",
  medio: "propios_medios",
  sinCirugia: "alta_voluntaria",
} as const;

describe("egreso: se va sin operarse, clave y reintento", () => {
  it("cierra el protocolo y egresa en un solo guardado, con la clave del envío (1376)", async () => {
    const f = clienteFalso({ fn_egresar_censo: EGRESO });
    const r = await egresarCaso(f.cliente, ESTANCIA, PLAN, CLAVE);
    expect(f.nombres()).toEqual(["fn_egresar_censo"]);
    expect(f.llamadas[0].args).toMatchObject({
      p_estancia: ESTANCIA,
      p_tipo: "alta_voluntaria",
      p_sin_cirugia: "alta_voluntaria",
      p_clave: CLAVE,
    });
    expect(r.refrescar).toBe(true);
    expect(r.respuesta).toMatchObject({ ok: true, valor: { egresado: true, estado: "egresado" } });
  });

  it("si el egreso falla no quedó nada a medias que reabrir", async () => {
    const f = clienteFalso({ fn_egresar_censo: REGLA });
    const r = await egresarCaso(f.cliente, ESTANCIA, PLAN, CLAVE);
    expect(f.nombres()).toEqual(["fn_egresar_censo"]);
    expect(r).toEqual({
      respuesta: { ok: false, codigo: "regla", error: "Tiene pendientes abiertos." },
      refrescar: true,
    });
  });

  it("una pantalla de antes, sin clave, sigue funcionando; y pasar a otro servicio lleva la suya", async () => {
    const f = clienteFalso({ fn_egresar_censo: EGRESO, fn_egresar_cambio_servicio: EGRESO });
    await egresarCaso(f.cliente, ESTANCIA, PLAN, undefined as unknown as string);
    expect(f.llamadas[0].args).not.toHaveProperty("p_clave");
    const cambio = { tipo: "cambio_servicio", destino: "Medicina interna" } as const;
    await egresarCaso(f.cliente, ESTANCIA, cambio, CLAVE);
    expect(f.llamadas[1]).toMatchObject({
      nombre: "fn_egresar_cambio_servicio",
      args: { p_clave: CLAVE },
    });
  });

  it("si la base lo soltó por un bloqueo mutuo, lo repite sola una vez, con la misma clave", async () => {
    const BLOQUEO = { data: null, error: { code: "40P01", message: "deadlock detected" } };
    const una = clienteFalso({ fn_egresar_censo: [BLOQUEO, EGRESO] });
    expect((await egresarCaso(una.cliente, ESTANCIA, PLAN, CLAVE)).respuesta.ok).toBe(true);
    expect(una.nombres()).toEqual(["fn_egresar_censo", "fn_egresar_censo"]);
    expect(una.llamadas[1]).toEqual(una.llamadas[0]);

    const dos = clienteFalso({ fn_egresar_censo: BLOQUEO });
    const r = await egresarCaso(dos.cliente, ESTANCIA, PLAN, CLAVE);
    expect(dos.nombres()).toHaveLength(2);
    expect(r.respuesta).toEqual({
      ok: false,
      codigo: "regla",
      error: "Dos personas guardaron al mismo tiempo y esto no se guardó. Inténtalo de nuevo.",
    });
  });
});

describe("egreso con cirugía programada (1475)", () => {
  const VISTA = {
    id: "22222222-2222-4222-8222-222222222222",
    sala: "Sala 2",
    fecha: "2027-01-08",
    hora: "08:00",
  };
  const ALTA = { tipo: "alta", medio: "propios_medios" } as const;

  it("manda el material que se veía, y que no había; sin él, la base no lo compara", async () => {
    const material = { que: "Placa", confirmado: false };
    const f = clienteFalso({ fn_egresar_censo: EGRESO });
    const vistas = [{ ...VISTA, material }, { ...VISTA, material: null }, VISTA];
    const cirugia = { motivo: "no_quiere", vistas } as const;
    await egresarCaso(f.cliente, ESTANCIA, { ...ALTA, cirugia }, CLAVE);
    const { id, ...lugar } = VISTA;
    const suya = { cirugia_id: id, ...lugar };
    const args = f.llamadas[0].args as { p_cirugia: { vistas: object[] } };
    expect(args.p_cirugia).toMatchObject({
      vistas: [{ ...suya, material }, { ...suya, material: null }, suya],
    });
    expect(args.p_cirugia.vistas[2]).not.toHaveProperty("material");
  });
  it("manda el motivo y lo que se veía, y dice qué quitó", async () => {
    const quitada = { que: "Clavo", sala: "Sala 2", fecha: "2027-01-08", hora: "08:00" };
    const f = clienteFalso({
      fn_egresar_censo: {
        data: {
          ...(EGRESO.data as object),
          quirofano: { quitadas: [{ ...quitada, material: { que: "Placa", cancelado: true } }] },
        },
        error: null,
      },
    });
    const cirugia = { motivo: "otra", detalle: " Se va a su pueblo ", vistas: [VISTA] } as const;
    const r = await egresarCaso(f.cliente, ESTANCIA, { ...ALTA, cirugia }, CLAVE);
    expect(f.llamadas[0].args).toMatchObject({
      p_cirugia: {
        motivo: "otra",
        detalle: "Se va a su pueblo",
        vistas: [{ cirugia_id: VISTA.id, sala: "Sala 2", fecha: "2027-01-08", hora: "08:00" }],
      },
    });
    expect(r.respuesta).toMatchObject({
      ok: true,
      valor: { quitadas: [{ ...quitada, material: { que: "Placa", cancelado: true } }] },
    });
  });

  it("sin cirugía a la vista lo dice: si alguien la programó mientras tanto, la base no guarda", async () => {
    const f = clienteFalso({ fn_egresar_censo: EGRESO, fn_egresar_cambio_servicio: EGRESO });
    await egresarCaso(f.cliente, ESTANCIA, ALTA, CLAVE);
    const cambio = { tipo: "cambio_servicio", destino: "Medicina interna" } as const;
    await egresarCaso(f.cliente, ESTANCIA, cambio, CLAVE);
    for (const l of f.llamadas)
      expect(l.args).toMatchObject({ p_cirugia: { motivo: null, detalle: null, vistas: [] } });
  });

  it("lo que llega mal formado del navegador no pasa a la base", async () => {
    const f = clienteFalso({ fn_egresar_censo: EGRESO });
    const cirugia = { motivo: "constructor", vistas: [{ ...VISTA, id: "x" }, null] };
    await egresarCaso(f.cliente, ESTANCIA, { ...ALTA, cirugia: cirugia as never }, CLAVE);
    expect(f.llamadas[0].args).toMatchObject({ p_cirugia: { motivo: null, vistas: [] } });
  });
});

describe("candado de alta: se va sin operarse y luego la salida", () => {
  it("si la salida falla, reabre el protocolo que cerró; si reabrir falla, el error es el de la salida", async () => {
    const falla = clienteFalso({
      fn_se_va_sin_operarse: CIERRE,
      fn_actualizacion_diaria: REGLA,
      fn_deshacer_sin_operarse: {
        data: null,
        error: { code: "P0001", message: "Ya pasó el plazo." },
      },
    });
    const r = await actualizarHoyCaso(falla.cliente, ESTANCIA, "puede_irse", "", CLAVE, "traslado");
    expect(falla.nombres()).toEqual([
      "fn_se_va_sin_operarse",
      "fn_actualizacion_diaria",
      "fn_deshacer_sin_operarse",
    ]);
    expect(r.respuesta).toEqual({
      ok: false,
      codigo: "regla",
      error: "Tiene pendientes abiertos.",
    });
  });

  it("si no cerró nada, no hay qué reabrir", async () => {
    const nada = clienteFalso({
      fn_se_va_sin_operarse: { data: { cerrados: 0, estado: "listo_para_alta" }, error: null },
      fn_actualizacion_diaria: REGLA,
    });
    await actualizarHoyCaso(nada.cliente, ESTANCIA, "puede_irse", "", CLAVE, "traslado");
    expect(nada.nombres()).toEqual(["fn_se_va_sin_operarse", "fn_actualizacion_diaria"]);
  });
});

describe("egreso: lo que contesta", () => {
  it("si otra persona ya lo egresó no se vuelve a leer: el aviso se queda en la hoja (1376)", async () => {
    const error = { code: "P0001", message: "Ya estaba egresado: alta a su casa." };
    const f = clienteFalso({ fn_egresar_censo: { data: null, error } });
    const r = await egresarCaso(
      f.cliente,
      ESTANCIA,
      { tipo: "alta", medio: "propios_medios" },
      CLAVE,
    );
    expect(r).toEqual({
      respuesta: { ok: false, codigo: "regla", error: error.message },
      refrescar: false,
    });
  });

  it("sin motivo no se cierra nada: solo la salida", async () => {
    const f = clienteFalso({ fn_egresar_censo: EGRESO });
    await egresarCaso(f.cliente, ESTANCIA, { tipo: "alta", medio: "propios_medios" }, CLAVE);
    expect(f.nombres()).toEqual(["fn_egresar_censo"]);
  });

  it("la forma se revisa antes que la sesión, y sin sesión no se toca la base", async () => {
    const f = clienteFalso({}, null);
    const forma = await egresarCaso(f.cliente, ESTANCIA, { tipo: "alta" }, CLAVE);
    expect(forma).toEqual({
      respuesta: { ok: false, codigo: "dato", error: "Falta cómo se va." },
      refrescar: false,
    });
    const sesion = await egresarCaso(f.cliente, ESTANCIA, PLAN, CLAVE);
    expect(sesion.respuesta).toMatchObject({ ok: false, codigo: "sesion" });
    expect(sesion.refrescar).toBe(false);
    expect(f.llamadas).toEqual([]);
  });

  it("con sesión, avisa a quien llama antes de tocar la base", async () => {
    const f = clienteFalso({ fn_egresar_censo: EGRESO });
    const orden: string[] = [];
    await egresarCaso(f.cliente, ESTANCIA, { tipo: "alta", medio: "propios_medios" }, CLAVE, {
      alCapturar: (s) => orden.push(`captura:${s.personalId}:${f.llamadas.length}`),
    });
    expect(orden).toEqual(["captura:r:0"]);
  });
});

describe("«Deshacer» un egreso (1376)", () => {
  const VUELVE = { data: { estancia_id: ESTANCIA, cama: null }, error: null };
  const egreso = "2026-12-01T14:30:00.123456+00:00";

  it("desde el aviso nunca va como de otra persona, aunque se pida", async () => {
    const f = clienteFalso({ fn_regresar_al_censo: VUELVE });
    const r = await deshacerEgresoCaso(f.cliente, ESTANCIA, {
      egreso,
      desde: "aviso",
      deOtraPersona: true,
    });
    expect(f.llamadas[0].args).toEqual({
      p_estancia: ESTANCIA,
      p_motivo: "Deshecho desde el aviso del egreso",
      p_egreso: egreso,
      p_de_otra_persona: false,
    });
    expect(r.respuesta).toEqual({ ok: true, valor: { cama: null, cirugias: [] } });
  });

  it("dice qué pasó con la cirugía que el egreso había quitado (1475)", async () => {
    const cirugia = { que: "Clavo", sala: "Sala 2", fecha: "2027-01-08", hora: "08:00" };
    const f = clienteFalso({
      fn_regresar_al_censo: {
        data: {
          estancia_id: ESTANCIA,
          cama: "305",
          quirofano: {
            cirugias: [
              {
                ...cirugia,
                resultado: "por_programar",
                motivo: "ocupado",
                texto: "Su lugar ya se ocupó: quedó por programar",
                material: { que: "Placa", resultado: "solicitado" },
              },
            ],
          },
        },
        error: null,
      },
    });
    const r = await deshacerEgresoCaso(f.cliente, ESTANCIA, { egreso, desde: "aviso" });
    expect(r.respuesta).toEqual({
      ok: true,
      valor: {
        cama: "305",
        cirugias: [
          {
            ...cirugia,
            resultado: "por_programar",
            motivo: "ocupado",
            texto: "Su lugar ya se ocupó: quedó por programar",
            material: { que: "Placa", igual: false },
          },
        ],
      },
    });
  });

  it("pasado el corte, a quien no es el jefe se le dice la regla, no que terminó su sesión", async () => {
    const message = "Ya pasó el corte de las 07:00: solo el jefe puede regresarlo al censo.";
    const f = clienteFalso({
      fn_regresar_al_censo: {
        data: null,
        error: { code: "42501", message, hint: "pasado_el_corte" },
      },
    });
    const r = await deshacerEgresoCaso(f.cliente, ESTANCIA, { egreso, desde: "aviso" });
    expect(r).toEqual({
      respuesta: { ok: false, codigo: "regla", error: message },
      refrescar: true,
    });
  });

  it("desde «Egresos de hoy», confirmado; sin motivo inventado y con el egreso que se vio", async () => {
    const f = clienteFalso({ fn_regresar_al_censo: VUELVE });
    await deshacerEgresoCaso(f.cliente, ESTANCIA, {
      egreso,
      desde: "egresos_de_hoy",
      deOtraPersona: true,
    });
    expect(f.llamadas[0].args).toEqual({
      p_estancia: ESTANCIA,
      p_egreso: egreso,
      p_de_otra_persona: true,
    });
    const nada = await deshacerEgresoCaso(f.cliente, ESTANCIA, {
      egreso: null,
      desde: "egresos_de_hoy",
    });
    expect(nada.respuesta.ok).toBe(false);
    expect(f.llamadas).toHaveLength(1);
  });
});

describe("Actualizar hoy: el motivo corregido", () => {
  const MOTIVO = { texto: "lo mío", visto: null };
  const mandar = (f: ReturnType<typeof clienteFalso>) =>
    actualizarHoyCaso(f.cliente, ESTANCIA, "sigue_igual", "", CLAVE, null, MOTIVO);

  it("si otra persona lo cambió, la respuesta trae lo que dice ahora", async () => {
    const f = clienteFalso({
      fn_actualizacion_diaria: {
        data: null,
        error: {
          code: "PT409",
          message: "Este paciente cambió mientras lo veías.",
          hint: "dato_cambio",
          details: JSON.stringify({ datos: [{ dato: "motivo", ahora: "lo de otra" }] }),
        },
      },
    });
    const r = await mandar(f);
    expect(f.llamadas[0].args).toMatchObject({ p_motivo: "lo mío" });
    expect(r.respuesta).toMatchObject({
      ok: false,
      codigo: "regla",
      choque: { tipo: "cambio", datos: [{ dato: "motivo", ahora: "lo de otra" }] },
    });
  });

  it("si la base no contestó, no trae aviso: no se sabe qué hay", async () => {
    const f = clienteFalso({
      fn_actualizacion_diaria: { data: null, error: { code: "PGRST000", message: "sin conexión" } },
    });
    expect((await mandar(f)).respuesta).not.toHaveProperty("choque");
  });
});

describe("cambio de cama con lo que se veía (1419)", () => {
  const visto = congelar({ cama: { cama: "101", ajena: false } });
  const clave = ESTANCIA;

  it("manda la cama, la que se veía y la clave en un solo viaje", async () => {
    const f = clienteFalso({
      fn_cambiar_cama: { data: { cama: "102", cambio: true }, error: null },
    });
    const r = await cambiarCamaCaso(f.cliente, ESTANCIA, { cama: "102", visto, clave });
    expect(f.llamadas).toEqual([
      {
        nombre: "fn_cambiar_cama",
        args: {
          p_estancia: ESTANCIA,
          p_cama: "102",
          p_de_otro_servicio: false,
          p_visto: { cama: { cama: "101", ajena: false } },
          p_clave: clave,
        },
      },
    ]);
    expect(r.respuesta).toEqual({ ok: true, valor: { cama: "102", cambio: true } });
  });

  it("si otra persona la cambió, la pantalla recibe qué hay, quién y cuándo", async () => {
    const f = clienteFalso({
      fn_cambiar_cama: {
        data: null,
        error: {
          code: "PT409",
          message: "Alguien lo cambió",
          hint: "dato_cambio",
          details: JSON.stringify({
            datos: [
              {
                dato: "cama",
                ahora: { cama: "102", ajena: false },
                por: { nombre: "Beto Ficticio", tipo: "residente", grado: "R3", tu: false },
                en: "2026-12-26T12:00:00Z",
              },
            ],
          }),
        },
      },
    });
    const r = await cambiarCamaCaso(f.cliente, ESTANCIA, { cama: "103", visto, clave });
    expect(r.refrescar).toBe(true);
    expect(r.respuesta).toMatchObject({
      ok: false,
      codigo: "regla",
      choque: { tipo: "cambio", datos: [{ dato: "cama", por: { nombre: "Beto Ficticio" } }] },
    });
  });

  it("sin lo visto no se guarda", async () => {
    const f = clienteFalso({});
    const r = await cambiarCamaCaso(f.cliente, ESTANCIA, {
      cama: "102",
      visto: null as never,
      clave,
    });
    expect(r.respuesta).toMatchObject({ ok: false, codigo: "dato" });
    expect(f.nombres()).toEqual([]);
  });
});

describe("estado y grave con lo que se veía (1419)", () => {
  const visto = congelar({ estado: { estado: "listo_para_alta" as const, motivo: null } });
  const FALLO = { data: null, error: { code: "PT409", message: "Alguien lo cambió" } };

  it("alta demorada manda lo visto y cierra el protocolo en el mismo guardado", async () => {
    const f = clienteFalso({});
    await altaDemoradaCaso(f.cliente, ESTANCIA, {
      causa: "Papeleo",
      sinCirugia: "manejo_conservador",
      visto,
    });
    expect(f.llamadas).toEqual([
      {
        nombre: "fn_cambiar_estado",
        args: {
          p_estancia: ESTANCIA,
          p_estado: "alta_demorada",
          p_motivo: "Papeleo",
          p_visto: { estado: { estado: "listo_para_alta", motivo: null } },
          p_sin_cirugia: "manejo_conservador",
        },
      },
    ]);
  });

  it("deshacer dice qué dejó, para no regresar lo de otra persona", async () => {
    const f = clienteFalso({});
    await volverAEstadoCaso(f.cliente, ESTANCIA, {
      a: { estado: "listo_para_alta", motivo: null },
      dejo: { estado: "alta_demorada", motivo: "Papeleo" },
    });
    expect(f.llamadas[0].args).toMatchObject({
      p_estado: "listo_para_alta",
      p_visto: { estado: { estado: "alta_demorada", motivo: "Papeleo" }, deshace: true },
    });
  });

  it("traslado: si el estado ya cambió, no se anota nada", async () => {
    const f = clienteFalso({ fn_cambiar_estado: FALLO });
    const ops = [{ tipo: "tercer_nivel" as const, fecha: "2026-12-26T12:00:00Z" }];
    await tercerNivelCaso(f.cliente, ESTANCIA, ops as never, visto);
    expect(f.nombres()).toEqual(["fn_cambiar_estado"]);
  });

  it("salida del operado: con lo que se veía y lo grave en un solo guardado, y cada pendiente con su clave", async () => {
    const ops = [
      { tipo: "salida", salida: "en_evolucion", motivo: "Se agravó" },
      { tipo: "grave", motivo: "Sangrado" },
      { tipo: "pendiente_libre", texto: "Curación" },
    ] as const;
    const estado = { estado: "en_evolucion", motivo: "Vigilancia" };
    const d = {
      visto: congelar({ grave: { grave: false, motivo: null } }),
      loVisto: { estado, otra: 1 },
      clave: CLAVE,
    };
    const choca = clienteFalso({ fn_salida_operado: FALLO });
    await guardarSalidaCaso(choca.cliente, ESTANCIA, null, [...ops], d);
    expect(choca.nombres()).toEqual(["fn_salida_operado"]);

    const f = clienteFalso({
      fn_salida_operado: { data: { estado: "en_evolucion" }, error: null },
    });
    await guardarSalidaCaso(f.cliente, ESTANCIA, null, [...ops], d);
    expect(f.nombres()).toEqual(["fn_salida_operado", "fn_crear_pendiente"]);
    const [salida, pendiente] = f.llamadas.map((x) => x.args as { p_clave: string });
    expect(salida).toMatchObject({
      p_grave: "Sangrado",
      p_visto: { estado, grave: { grave: false, motivo: null } },
    });
    expect((salida as unknown as { p_visto: object }).p_visto).not.toHaveProperty("otra");
    for (const x of [salida, pendiente])
      expect(x.p_clave).toMatch(/^22222222-2222-4222-8222-2222222222/);
    expect(pendiente.p_clave).not.toBe(salida.p_clave);
  });

  it("salida del operado sin marcarlo grave: lo grave no se compara, y sin el estado visto tampoco", async () => {
    const ops = [{ tipo: "salida", salida: "alta" }] as const;
    const visto = congelar({ grave: { grave: false, motivo: null } });
    const f = clienteFalso({ fn_salida_operado: { data: {}, error: null } });
    await guardarSalidaCaso(f.cliente, ESTANCIA, null, [...ops], { visto, clave: CLAVE });
    expect(f.llamadas[0].args).not.toHaveProperty("p_visto");
    expect(f.llamadas[0].args).not.toHaveProperty("p_grave");
  });
});

describe("requiere cirugía, material e iniciar protocolo con lo que se veía (1474)", () => {
  const VISTO = {
    cirugia: null,
    material: null,
    estado: { estado: "en_evolucion" as const, motivo: null },
  };
  const visto = congelar(VISTO);
  const RESPUESTA = { data: { estado: "recien_ingresado", inicio_id: CLAVE }, error: null };

  it("las dos respuestas van en un solo guardado, también si el material es «No»", async () => {
    const f = clienteFalso({ fn_responder_cirugia: RESPUESTA });
    const d = { requiere: true, requiereMaterial: false, visto, clave: CLAVE };
    expect((await responderCirugiaCaso(f.cliente, ESTANCIA, d)).respuesta.ok).toBe(true);
    expect(f.llamadas).toEqual([
      {
        nombre: "fn_responder_cirugia",
        args: {
          p_estancia: ESTANCIA,
          p_requiere: true,
          p_material: false,
          p_visto: VISTO,
          p_clave: CLAVE,
        },
      },
    ]);
  });

  it("con «No» a la cirugía no se manda el material", async () => {
    const f = clienteFalso({ fn_responder_cirugia: RESPUESTA });
    const d = { requiere: false, requiereMaterial: true, visto, clave: CLAVE };
    await responderCirugiaCaso(f.cliente, ESTANCIA, d);
    expect(f.llamadas[0].args).not.toHaveProperty("p_material");
  });

  it("iniciar el protocolo también es una sola llamada; lo ya contestado no se manda", async () => {
    const f = clienteFalso({ fn_iniciar_protocolo: RESPUESTA });
    const d = { tipos: ["ecg", "ecg"], requiereMaterial: true, visto, clave: CLAVE };
    await iniciarProtocoloCaso(f.cliente, ESTANCIA, d);
    await iniciarProtocoloCaso(f.cliente, ESTANCIA, { ...d, requiereMaterial: null });
    expect(f.nombres()).toEqual(["fn_iniciar_protocolo", "fn_iniciar_protocolo"]);
    expect(f.llamadas[0].args).toEqual({
      p_estancia: ESTANCIA,
      p_tipos: ["ecg"],
      p_requiere_material: true,
      p_visto: VISTO,
      p_clave: CLAVE,
    });
    expect(f.llamadas[1].args).not.toHaveProperty("p_requiere_material");
  });

  it("sin lo visto no se guarda", async () => {
    const f = clienteFalso({});
    const nada = null as never;
    for (const r of [
      await responderCirugiaCaso(f.cliente, ESTANCIA, {
        requiere: true,
        visto: nada,
        clave: CLAVE,
      }),
      await iniciarProtocoloCaso(f.cliente, ESTANCIA, {
        tipos: ["ecg"],
        requiereMaterial: null,
        visto: nada,
        clave: CLAVE,
      }),
    ])
      expect(r.respuesta).toMatchObject({ ok: false, codigo: "dato" });
    expect(f.nombres()).toEqual([]);
  });
});

describe("egreso, otro servicio y actualizar llevan lo que se veía (1459)", () => {
  const VISTO = {
    cama: { cama: "S7", ajena: false },
    estado: { estado: "en_evolucion", motivo: null },
    pendientes: ["a"],
  };
  const CAMBIO = {
    data: null,
    error: {
      code: "PT409",
      message: "Alguien lo cambió",
      hint: "dato_cambio",
      details: JSON.stringify({ datos: [{ dato: "pendientes", ahora: "Curación" }] }),
    },
  };
  const casos = {
    fn_egresar_censo: (c: ClienteSupabase, v?: unknown) =>
      egresarCaso(c, ESTANCIA, PLAN, CLAVE, undefined, v),
    fn_egresar_cambio_servicio: (c: ClienteSupabase, v?: unknown) =>
      egresarCaso(
        c,
        ESTANCIA,
        { tipo: "cambio_servicio", destino: "Medicina interna" },
        CLAVE,
        undefined,
        v,
      ),
    fn_pasa_a_otro_servicio: (c: ClienteSupabase, v?: unknown) =>
      otroServicioCaso(
        c,
        ESTANCIA,
        { tipo: "otro_servicio", servicio: "Medicina interna", motivo: "Neumonía", conserva: true },
        undefined,
        v,
      ),
    fn_actualizacion_diaria: (c: ClienteSupabase, v?: unknown) =>
      actualizarHoyCaso(c, ESTANCIA, "sigue_igual", "", CLAVE, null, null, undefined, v),
  };
  it.each(Object.entries(casos))("%s", async (nombre, guardar) => {
    const f = clienteFalso({ [nombre]: CAMBIO });
    const r = await guardar(f.cliente, VISTO);
    expect(f.llamadas).toHaveLength(1);
    expect(f.llamadas[0]).toMatchObject({ nombre, args: { p_visto: VISTO } });
    expect(r).toMatchObject({
      refrescar: true,
      respuesta: { ok: false, codigo: "regla", choque: { datos: [{ dato: "pendientes" }] } },
    });
    // Una versión anterior no lo manda: ni la llave va.
    const vieja = clienteFalso({ [nombre]: CAMBIO });
    await guardar(vieja.cliente);
    expect(vieja.llamadas[0].args).not.toHaveProperty("p_visto");
  });
});

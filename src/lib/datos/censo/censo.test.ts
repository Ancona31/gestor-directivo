import { describe, expect, it } from "vitest";
import { ZONA_HORARIA } from "@/lib/dominio/fechas";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { AHORA, filaPrueba, horasAntes } from "@/lib/dominio/censo/fixtura.test-util";
import type { CensoCrudo } from "@/lib/dominio/censo";
import { demorasDesdeBase, textoPendiente } from "@/lib/dominio/censo";
import { ErrorCenso, errorCenso, fallaCenso } from "./errores";
import {
  armarCenso,
  conDemoras,
  leerCensoDelDia,
  leerEntregaDeGuardia,
  leerHoyEnElPiso,
} from "./lectura";
import {
  cambiarCama,
  capturarLaboratorios,
  egresar,
  ingresarPaciente,
  marcarAltaDemorada,
  registrarEnvioTercerNivel,
  resolverPendiente,
  sinContestar,
  restituirEstancia,
  marcarPendientesVistos,
  configurarTratanteModo,
  leerCargaPorMedico,
  crearPendienteLibre,
} from "./operaciones";
import { activarCama, altaCamas } from "./camas";
import {
  agregarLaboratorio,
  anularLaboratorioPersonalizado,
  corregirLaboratorio,
  leerLaboratoriosPersonalizados,
  leerSugerenciasLaboratorio,
} from "./laboratorios";
import { anularArchivo, editarAdjunto, leerAdjuntos } from "./adjuntos";

type Respuesta = { data?: unknown; error?: { code: string; message: string; hint?: string } };

/** Cliente falso: registra cada llamada a app.* y responde lo que diga `responder`. */
function clienteFalso(responder: (nombre: string, args: Record<string, unknown>) => Respuesta) {
  const llamadas: { esquema: string; nombre: string; args: Record<string, unknown> }[] = [];
  const cliente = {
    schema: (esquema: string) => ({
      rpc: async (nombre: string, args: Record<string, unknown> = {}) => {
        llamadas.push({ esquema, nombre, args });
        const r = responder(nombre, args);
        return { data: r.data ?? null, error: r.error ?? null };
      },
    }),
  } as unknown as ClienteSupabase;
  return { cliente, llamadas };
}

describe("errores de la base", () => {
  it("SQLSTATE y hint → código estable; el mensaje en español se conserva", () => {
    expect(
      errorCenso({
        code: "23505",
        message: "La cama 1 ya está ocupada por X",
        hint: "cama_ocupada",
      }),
    ).toMatchObject({ codigo: "cama_ocupada", message: "La cama 1 ya está ocupada por X" });
    expect(errorCenso({ code: "PT409", message: "cambió" }).codigo).toBe("conflicto_version");
    expect(errorCenso({ code: "22023", message: "Falta el diagnóstico" }).codigo).toBe(
      "dato_invalido",
    );
    expect(errorCenso({ code: "P0002", message: "x" }).codigo).toBe("no_encontrado");
    expect(errorCenso({ code: "P0001", message: "x" }).codigo).toBe("regla");
    expect(errorCenso({ code: "42501", message: "permission denied for function x" }).message).toBe(
      "Tu sesión no tiene permiso para esta acción.",
    );
    expect(errorCenso({ code: "42501", message: "Solo el jefe reasigna" }).message).toBe(
      "Solo el jefe reasigna",
    );
    expect(errorCenso({ code: "XX000", message: "boom" }).codigo).toBe("desconocido");
  });

  it("doble trabajo (0591): aviso con quién y cuándo, y si ya se cerró o solo avanzó", () => {
    const en = new Date(Date.now() - 125_000).toISOString();
    const cerrado = errorCenso({
      code: "P0001",
      message: "Ya lo cerró Dra. Lucía Cámara · hace 2 min",
      hint: "ya_cerrado",
      details: JSON.stringify({
        ya: "cerrado",
        por: { id: "x", nombre: "Dra. Lucía Cámara Peniche", tipo: "medico_base", grado: null },
        en,
      }),
    });
    expect(cerrado).toMatchObject({ codigo: "ya_hecho", yaHecho: "cerrado" });
    expect(cerrado.message).toBe("Ya lo cerró Dra. Cámara · hace 2 min");
    expect(fallaCenso(cerrado)).toEqual({
      ok: false,
      error: "Ya lo cerró Dra. Cámara · hace 2 min",
      regla: true,
      yaHecho: "cerrado",
    });
    // Sin detail legible se queda el mensaje de la base.
    const avanzado = errorCenso({
      code: "P0001",
      message: "Ya la entregó R2",
      hint: "ya_avanzado",
    });
    expect(avanzado).toMatchObject({
      codigo: "ya_hecho",
      yaHecho: "avanzado",
      message: "Ya la entregó R2",
    });
    expect(fallaCenso(errorCenso({ code: "P0001", message: "x" }))).toEqual({
      ok: false,
      error: "x",
      regla: true,
    });
  });
});

describe("operaciones: arman la llamada a app.fn_*", () => {
  it("ingreso con lo que ya traía: dos llamadas idempotentes, sin argumentos vacíos", async () => {
    const { cliente, llamadas } = clienteFalso((n) =>
      n === "fn_ingresar_paciente"
        ? {
            data: {
              estancia_id: "e",
              paciente_id: "p",
              resultado: "creada",
              medico_tratante_id: "m",
              reingreso_de_id: null,
              reingreso_dias: null,
            },
          }
        : { data: { estado: "listo_para_programar", semaforo: { color: "verde", motivos: [] } } },
    );
    const r = await ingresarPaciente(cliente, {
      clave: "c",
      nombre: "Paciente Prueba",
      via: "urgencias",
      nss: "9900000001",
      agregado: "1M1990OR",
      diagnosticoTexto: "Fractura",
      labs: { hb: 13, tpSeg: 12, plaquetas: 200_000 },
      protocolo: ["ecg", "rx_torax"],
    });
    expect(llamadas.map((l) => [l.esquema, l.nombre])).toEqual([
      ["app", "fn_ingresar_paciente"],
      ["app", "fn_completar_ingreso"],
    ]);
    expect(llamadas[0].args).toEqual({
      p_clave_idempotencia: "c",
      p_nombre_completo: "Paciente Prueba",
      p_via_ingreso: "urgencias",
      p_nss: "9900000001",
      p_agregado: "1M1990OR",
      p_diagnostico_texto: "Fractura",
      p_sin_contestar: ["cronicas", "alergias", "anticoagulante"],
    });
    expect(llamadas[1].args).toEqual({
      p_estancia: "e",
      p_hb: 13,
      p_tp_seg: 12,
      p_plaquetas: 200_000,
      p_protocolo: ["ecg", "rx_torax"],
    });
    expect(r).toMatchObject({
      estanciaId: "e",
      resultado: "creada",
      completado: { estado: "listo_para_programar" },
    });
  });

  it("ya internado: no completa nada", async () => {
    const { cliente, llamadas } = clienteFalso(() => ({
      data: {
        estancia_id: "e",
        paciente_id: "p",
        resultado: "ya_internado",
        medico_tratante_id: null,
      },
    }));
    const r = await ingresarPaciente(cliente, {
      clave: "c",
      nombre: "X",
      via: "urgencias",
      nss: "1",
      agregado: "1M1990OR",
      labs: { hb: 9 },
    });
    expect(llamadas).toHaveLength(1);
    expect(r.completado).toBeNull();
  });

  it("agregado actualizado a propósito: primero se cambia (misma clave) y se ingresa con el nuevo", async () => {
    const { cliente, llamadas } = clienteFalso((n) => ({
      data:
        n === "fn_ingresar_paciente"
          ? { estancia_id: "e", paciente_id: "p", resultado: "creada", medico_tratante_id: null }
          : { resultado: "actualizado", paciente_id: "p" },
    }));
    await ingresarPaciente(cliente, {
      clave: "c",
      nombre: "X",
      via: "urgencias",
      nss: "9900000001",
      agregado: "1M1960OR",
      agregadoNuevo: "1M1960PE",
    });
    expect(llamadas.map((l) => l.nombre)).toEqual([
      "fn_actualizar_agregado",
      "fn_ingresar_paciente",
    ]);
    expect(llamadas[0].args).toEqual({
      p_clave_idempotencia: "c",
      p_nss: "9900000001",
      p_agregado: "1M1960OR",
      p_agregado_nuevo: "1M1960PE",
    });
    expect(llamadas[1].args).toMatchObject({ p_clave_idempotencia: "c", p_agregado: "1M1960PE" });
  });

  it("errores se lanzan como ErrorCenso", async () => {
    const { cliente } = clienteFalso(() => ({
      error: {
        code: "23505",
        message: "La cama 3 ya está ocupada por Paciente Prueba",
        hint: "cama_ocupada",
      },
    }));
    await expect(cambiarCama(cliente, "e", "3")).rejects.toBeInstanceOf(ErrorCenso);
    await expect(cambiarCama(cliente, "e", "3")).rejects.toMatchObject({ codigo: "cama_ocupada" });
  });

  it("cada envoltorio usa su función y sus parámetros", async () => {
    const { cliente, llamadas } = clienteFalso((n) => ({
      data:
        n === "fn_capturar_laboratorios"
          ? {
              laboratorio_id: "l",
              repetido: false,
              contexto: "posquirurgico",
              cirugia_id: "c",
              alertas: [],
            }
          : n === "fn_cambiar_cama"
            ? { cama: null, intercambiada_con: null, cama_de_la_otra: null }
            : n === "fn_resolver_pendiente"
              ? { pendiente: { id: "p" }, siguiente: null }
              : {},
    }));
    await capturarLaboratorios(cliente, "e", { hb: 7.5, clave: "k" });
    await marcarAltaDemorada(cliente, "e", "Sin ambulancia", { version: 4 });
    await cambiarCama(cliente, "e", null);
    await registrarEnvioTercerNivel(cliente, "e", null);
    await resolverPendiente(cliente, "p");
    await egresar(cliente, "e", { tipo: "defuncion" });
    await egresar(cliente, "e", { tipo: "traslado", medio: "propios_medios", destino: "UMAE" });
    await egresar(cliente, "e", {
      tipo: "alta",
      medio: "ambulancia",
      ambulancia: "no_solicitada",
      pendientes: "uno_por_uno",
      decisiones: [{ pendienteId: "p", decision: "consulta_externa" }],
    });
    expect(llamadas.map((l) => [l.nombre, l.args])).toEqual([
      ["fn_capturar_laboratorios", { p_estancia: "e", p_hb: 7.5, p_clave_idempotencia: "k" }],
      [
        "fn_cambiar_estado",
        { p_estancia: "e", p_estado: "alta_demorada", p_motivo: "Sin ambulancia", p_version: 4 },
      ],
      ["fn_cambiar_cama", { p_estancia: "e", p_cama: "" }],
      ["fn_envio_tercer_nivel", { p_estancia: "e", p_enviar: false }],
      ["fn_resolver_pendiente", { p_pendiente: "p" }],
      ["fn_egresar_censo", { p_estancia: "e", p_tipo: "defuncion" }],
      [
        "fn_egresar_censo",
        { p_estancia: "e", p_tipo: "traslado", p_medio: "propios_medios", p_destino: "UMAE" },
      ],
      [
        "fn_egresar_censo",
        {
          p_estancia: "e",
          p_tipo: "alta",
          p_medio: "ambulancia",
          p_ambulancia: "no_solicitada",
          p_pendientes: "uno_por_uno",
          p_decisiones: [{ pendiente_id: "p", decision: "consulta_externa" }],
        },
      ],
    ]);
  });
});

function crudo(pacientes = [filaPrueba()]): CensoCrudo {
  return {
    fecha_bitacora: "2026-11-29",
    desde: "2026-11-29T13:00:00Z",
    hasta: "2026-11-30T13:00:00Z",
    generado_en: AHORA.toISOString(),
    servicio: { id: "s", nombre: "Ortopedia de prueba" },
    config: { glucosa_no_operable: 180 },
    ocupacion: {
      estancias_activas: pacientes.length,
      en_cama_ajena: 0,
      camas_censables: 10,
      porcentaje: 10,
    },
    contadores_base: { ingresos: 1, egresos: 0, cirugias_realizadas: 1 },
    pacientes,
    egresos_del_dia: [],
    cirugias_dia_previo: [],
  };
}

describe("ingreso: lo saltado y el posquirúrgico con suplencia", () => {
  it("solo lo no contestado queda como pregunta", () => {
    expect(sinContestar({})).toEqual(["cronicas", "alergias", "anticoagulante"]);
    expect(
      sinContestar({ comorbilidades: [], sinAlergiasConocidas: true, anticoagulante: false }),
    ).toEqual([]);
    expect(sinContestar({ comorbilidades: ["diabetes"], alergias: ["penicilina"] })).toEqual([
      "anticoagulante",
    ]);
  });

  it("posquirúrgico: cirugía, titular suplido, lado y labs de control", async () => {
    const { cliente, llamadas } = clienteFalso((n) =>
      n === "fn_ingresar_paciente"
        ? {
            data: {
              estancia_id: "e",
              paciente_id: "p",
              resultado: "creada",
              medico_tratante_id: "m3",
              reingreso_de_id: null,
              reingreso_dias: null,
              requiere_protocolo: false,
              estado: "en_evolucion",
            },
          }
        : { data: { estado: "en_evolucion", semaforo: { color: "amarillo", motivos: [] } } },
    );
    const r = await ingresarPaciente(cliente, {
      clave: "c",
      nombre: "Paciente Prueba",
      via: "posquirurgico",
      nss: "9900000001",
      agregado: "1M1990OR",
      diagnosticoCie10: "S72.0",
      lado: "derecho",
      cirugiaId: "cx",
      suplencia: true,
      medicoTratanteId: "m3",
      comorbilidades: [],
      sinAlergiasConocidas: true,
      anticoagulante: false,
      pedirHbPosquirurgica: true,
      labsEspeciales: ["Tiempos de coagulación"],
    });
    expect(llamadas[0].args).toMatchObject({
      p_lado: "derecho",
      p_cirugia_id: "cx",
      p_tratante_suplido: true,
      p_medico_tratante_id: "m3",
      p_sin_contestar: [],
    });
    expect(llamadas[1]).toMatchObject({
      nombre: "fn_completar_ingreso",
      args: {
        p_estancia: "e",
        p_pedir_hb_posquirurgica: true,
        p_labs_especiales: ["Tiempos de coagulación"],
      },
    });
    expect(r).toMatchObject({
      requiereProtocolo: false,
      estado: "en_evolucion",
      medicoTratanteId: "m3",
    });
  });
});

describe("censo del día armado", () => {
  it("lee app.censo_del_dia con la sesión y deriva lo de cada paciente", async () => {
    const { cliente, llamadas } = clienteFalso(() => ({ data: crudo() }));
    const c = await leerCensoDelDia(cliente, AHORA);
    // El censo y, en paralelo, las asignaciones de los pendientes del médico de base (0352) y
    // los prioritarios del jefe (0380), el primer tiempo de las solicitudes (0401) y las altas
    // iniciadas (0530).
    expect(llamadas).toEqual([
      { esquema: "app", nombre: "censo_del_dia", args: {} },
      { esquema: "app", nombre: "asignaciones_de_pendientes", args: {} },
      { esquema: "app", nombre: "prioritarios", args: {} },
      { esquema: "app", nombre: "solicitudes_de_pendientes", args: {} },
      { esquema: "app", nombre: "hilos_de_valoracion", args: {} },
      // «Dar de alta» (0530): las altas iniciadas vigentes.
      { esquema: "app", nombre: "altas_iniciadas_vigentes", args: {} },
      // Alta demorada guardada (1126): quién la marcó y cuándo.
      { esquema: "app", nombre: "demoras_de_alta", args: {} },
      { esquema: "app", nombre: "ingresos_por_completar", args: {} },
      // Preguntas cerradas con «No aplica» (1345): no se leen como «Ninguna» ni «No toma».
      { esquema: "app", nombre: "antecedentes_sin_contestar", args: {} },
      // Cuántos donadores llegaron (1501).
      { esquema: "app", nombre: "donadores_de_pacientes", args: {} },
    ]);
    expect(c.config.glucosa_no_operable).toBe(180);
    expect(c.contadores).toMatchObject({
      hospitalizados: 1,
      ingresos: 1,
      ocupacion: { porcentaje: 10 },
    });
    expect(c.pacientes[0]).toMatchObject({
      numero: 1,
      // Ingresó hace 30 h con el protocolo incompleto: «Completar protocolo» (0420), no «recién».
      estadoEfectivo: "en_protocolo",
      siguientePaso: { accion: "completar_protocolo" },
      relojMeta: { nivel: "amarillo", detenido: false },
      alertaRoja: false,
    });
  });

  it("con lista pide solo a esos pacientes y no trae lo que sale de verlos a todos", async () => {
    const id = "0190aaaa-0000-7000-8000-000000000001";
    const { cliente, llamadas } = clienteFalso(() => ({ data: crudo() }));
    const c = await leerCensoDelDia(cliente, AHORA, { estancias: [id, "-".repeat(36)] });
    const conLista = llamadas.filter((l) => "p_estancias" in (l.args as object));
    expect(conLista).toEqual(
      ["censo_del_dia", "hilos_de_valoracion", "donadores_de_pacientes"].map((nombre) => ({
        esquema: "app",
        nombre,
        // Lo que no es un id no se manda: la base rechazaría la lista entera.
        args: { p_estancias: [id] },
      })),
    );
    for (const k of ["contadores", "graves", "cirugiasDiaPrevio"]) expect(c).not.toHaveProperty(k);
    expect(c.pacientes).toHaveLength(1);
    expect(c.pacientes[0]).not.toHaveProperty("numero");
    expect(c.pacientes[0]).not.toHaveProperty("comparteCama");

    // Lo demás, igual que en el censo completo.
    const todo = await leerCensoDelDia(cliente, AHORA);
    expect(todo.pacientes[0]).toMatchObject({ ...c.pacientes[0] });
    expect(todo).toMatchObject({ ...c });
  });

  it("una lista sin ningún id pide a nadie, no a todos", async () => {
    const { cliente, llamadas } = clienteFalso(() => ({ data: { ...crudo(), pacientes: [] } }));
    const c = await leerCensoDelDia(cliente, AHORA, { estancias: ["no-es-un-id"] });
    expect(llamadas[0]).toMatchObject({ nombre: "censo_del_dia", args: { p_estancias: [] } });
    expect(c.pacientes).toEqual([]);
  });

  it("«Anular ingreso» solo para quien ingresó o el jefe (la fila lo dice)", () => {
    const hasta = new Date(AHORA.getTime() + 10 * 60_000).toISOString();
    const leer = (puede_anular?: boolean) =>
      armarCenso(
        crudo([filaPrueba({ ingreso: { por: null, anulable_hasta: hasta, puede_anular } })]),
        AHORA,
      ).pacientes[0].anulableHasta;
    expect(leer(true)).toBe(hasta);
    expect(leer(false)).toBeNull();
    expect(leer(undefined)).toBe(hasta);
  });

  it("operado con sangrado > 100 ml sin Hb posterior: sugiere Hb; transfusión con Hb < 8", () => {
    const cirugia = {
      id: "c",
      estado: "realizada" as const,
      entrada_quirofano: horasAntes(6),
      salida_quirofano: horasAntes(4),
      sangrado_ml: 350,
      procedimiento: "Hemiartroplastia",
      salida: null,
    };
    const sinHb = armarCenso(crudo([filaPrueba({ cirugia })]), AHORA).pacientes[0];
    expect(sinHb.sugerirHbPosquirurgica).toBe(true);
    expect(sinHb.relojMeta).toMatchObject({ detenido: true, nivel: "amarillo" });
    expect(sinHb.siguientePaso.accion).toBe("marcar_salida");
    const conHb = armarCenso(
      crudo([
        filaPrueba({
          cirugia,
          labs: {
            hb: {
              valor: 7.6,
              tomado_en: horasAntes(1),
              contexto: "posquirurgico",
              laboratorio_id: "l",
            },
            tp: null,
            plaquetas: null,
            glucosa: null,
            tsh: null,
          },
          paciente: { ...filaPrueba().paciente, alergias: ["penicilina"] },
        }),
      ]),
      AHORA,
    ).pacientes[0];
    expect(conHb.sugerirHbPosquirurgica).toBe(false);
    expect(conHb.alertasLab.map((a) => a.clave)).toEqual([
      "hb_posquirurgica_baja",
      "valorar_transfusion",
    ]);
    expect(conHb.alertaRoja).toBe(true);
  });

  it("graves aparte, pendientes en texto, falta de actualización diaria y días-cama perdidos", () => {
    const c = armarCenso(
      crudo([
        filaPrueba({ estancia_id: "a" }),
        filaPrueba({
          estancia_id: "b",
          grave: true,
          estado: "alta_demorada",
          estado_motivo: "Sin ambulancia",
          estado_desde: horasAntes(50),
          horas_alta_demorada: 48,
          pendientes: [
            {
              id: "p1",
              tipo: "otro",
              descripcion: "Ecocardiograma",
              origen: "manual",
              datos: {},
              creado_en: horasAntes(2),
              anterior_id: null,
            },
          ],
          manejo_conjunto: {
            id: "mc-2",
            motivo: "TEP",
            servicio: "Medicina interna",
            origen: "pasa",
            desde: horasAntes(2),
          },
        }),
      ]),
      AHORA,
    );
    expect(c.graves).toEqual(["b"]);
    const b = c.pacientes[1];
    expect(b.numero).toBe(2);
    expect(b.pendientesTexto).toEqual(["Ecocardiograma"]);
    expect(b.faltaActualizacionHoy).toBe(true);
    expect(b.diasCamaPerdidos).toBe(2);
    expect(c.contadores.pendientesDeEgresar).toBe(1);
  });
});

describe("decisiones del 29-nov en la lectura", () => {
  it("avisos a la programación, ambulancia sugerida y texto de suplencia", () => {
    const p = armarCenso(
      crudo([
        filaPrueba({
          labs: {
            hb: {
              valor: 9.2,
              tomado_en: horasAntes(2),
              contexto: "prequirurgico",
              laboratorio_id: "l",
            },
            tp: null,
            plaquetas: null,
            glucosa: null,
            tsh: null,
          },
          valoraciones: {
            vpo: null,
            vpa: {
              valoracion_id: "v",
              resultado: "apto_con_recomendaciones",
              fecha: "2026-11-29",
              riesgo: "ASA III",
              nota: "Reservar 2 paquetes globulares",
            },
          },
          suplencia: {
            cirujano_id: "m2",
            cirujano: "Dr. Prueba M2",
            titular_id: "m3",
            titular: "Dr. Prueba M3",
          },
        }),
      ]),
      AHORA,
    ).pacientes[0];
    expect(p.avisosProgramacion).toHaveLength(2);
    expect(p.avisosProgramacion[1]).toBe("VPA con recomendaciones: Reservar 2 paquetes globulares");
    expect(p.ambulanciaSugerida).toBe(true);
    expect(p.suplenciaTexto).toBe("Operó Dr. Prueba M2 en suplencia de Dr. Prueba M3");
  });

  it("hoy en el piso y entrega de guardia: una llamada cada una", async () => {
    const { cliente, llamadas } = clienteFalso((n) => ({
      data:
        n === "entrega_de_guardia"
          ? {
              guardia: { fecha: "2026-11-29", desde: "x", hasta: "y" },
              generado_en: "z",
              secciones: [
                {
                  clave: "posoperados",
                  titulo: "Posoperados",
                  pacientes: [
                    filaPrueba({
                      suplencia: {
                        cirujano_id: "a",
                        cirujano: "Dr. A",
                        titular_id: "b",
                        titular: "Dr. B",
                      },
                    }),
                  ],
                },
              ],
            }
          : { guardia: { fecha: "2026-11-29" } },
    }));
    const h = await leerHoyEnElPiso(cliente);
    const g = await leerEntregaDeGuardia(cliente);
    // La entrega lee aparte, en paralelo, a quién asignó el médico de base cada pendiente (0352) y
    // en qué va cada uno: su solicitud (0401) y su hilo (0462).
    expect(llamadas.map((l) => l.nombre)).toEqual([
      "hoy_en_el_piso",
      "demoras_de_alta",
      "entrega_de_guardia",
      "asignaciones_de_pendientes",
      "solicitudes_de_pendientes",
      "hilos_de_valoracion",
      "ingresos_por_completar",
    ]);
    expect(h.guardia.fecha).toBe("2026-11-29");
    expect(g.secciones[0].suplencias).toEqual(["Operó Dr. A en suplencia de Dr. B"]);
  });

  it("entrega de guardia: el pendiente pedido por el médico de base dice «Para ti» (0352)", async () => {
    const pendiente = {
      id: "pe-1",
      tipo: "rx_torax" as const,
      descripcion: null,
      origen: "manual" as const,
      datos: { solicitado_por: { id: "mb", nombre: "Dra. Ana Cámara Ruiz" } },
      creado_en: "2026-11-29T10:00:00Z",
      anterior_id: null,
    };
    const { cliente } = clienteFalso((n) => ({
      data:
        n === "entrega_de_guardia"
          ? {
              guardia: { fecha: "2026-11-29", desde: "x", hasta: "y" },
              generado_en: "z",
              secciones: [
                {
                  clave: "ingresos",
                  titulo: "Ingresos",
                  pacientes: [filaPrueba({ pendientes: [pendiente] })],
                },
              ],
            }
          : [
              {
                pendiente_id: "pe-1",
                asignada_a: { id: "r1", nombre: "Luis Tun Cauich", grado: "R2" },
                asignada_por: { id: "mb", nombre: "Dra. Ana Cámara Ruiz" },
                para_mi: true,
              },
            ],
    }));
    const g = await leerEntregaDeGuardia(cliente);
    const x = g.secciones[0].pacientes[0].pendientes[0];
    expect(textoPendiente(x)).toMatch(/· Para ti · lo pidió /);
  });
});

describe("ronda 2: envoltorios", () => {
  it("restituir, vistos, modo, carga y camas", async () => {
    const { cliente, llamadas } = clienteFalso((n) => ({
      data:
        n === "fn_marcar_pendientes_vistos"
          ? 2
          : n === "carga_por_medico"
            ? { modo: "quien_ingresa", sin_tratante: 0, temporales_sin_base: 0, medicos: [] }
            : {},
    }));
    await restituirEstancia(cliente, "e");
    expect(await marcarPendientesVistos(cliente, "e")).toBe(2);
    await configurarTratanteModo(cliente, "rol_al_asignar_cama");
    expect(await leerCargaPorMedico(cliente)).toMatchObject({
      modo: "quien_ingresa",
      ya_no_estan: [],
    });
    await crearPendienteLibre(cliente, "e", "Solicitar interconsulta a Hematología");
    await altaCamas(cliente, ["301-A", "301-B"]);
    await activarCama(cliente, "c", false);
    expect(llamadas.map((l) => [l.nombre, l.args])).toEqual([
      ["fn_restituir_estancia", { p_estancia: "e" }],
      ["fn_marcar_pendientes_vistos", { p_estancia: "e" }],
      ["fn_configurar_tratante_modo", { p_modo: "rol_al_asignar_cama" }],
      ["carga_por_medico", {}],
      [
        "fn_crear_pendiente",
        { p_estancia: "e", p_tipo: "otro", p_descripcion: "Solicitar interconsulta a Hematología" },
      ],
      ["fn_alta_camas", { p_identificadores: ["301-A", "301-B"] }],
      ["fn_activar_cama", { p_cama: "c", p_activa: false }],
    ]);
  });
});

describe("ronda 3: laboratorios personalizados y adjuntos", () => {
  it("envoltorios con los argumentos de la base", async () => {
    const { cliente, llamadas } = clienteFalso(() => ({ data: [] }));
    await agregarLaboratorio(
      cliente,
      "e",
      { nombre: "NT-proBNP", valor: "1450", unidad: "pg/mL" },
      "k",
    );
    await agregarLaboratorio(cliente, "e", {
      nombre: "ANA",
      valor: "1:160",
      tomadoEn: "2026-11-30T10:00:00Z",
    });
    await corregirLaboratorio(
      cliente,
      "l",
      { nombre: "NT-proBNP", valor: "1500", unidad: "pg/mL" },
      1,
    );
    await anularLaboratorioPersonalizado(cliente, "l", "Era de otro paciente");
    await leerLaboratoriosPersonalizados(cliente, "e");
    await leerSugerenciasLaboratorio(cliente);
    await leerAdjuntos(cliente, "e");
    await editarAdjunto(cliente, "j", { modalidad: "rx", descripcion: "Cadera AP" }, 1);
    await anularArchivo(cliente, "a", "Foto equivocada");
    expect(llamadas.map((l) => [l.nombre, l.args])).toEqual([
      [
        "fn_agregar_laboratorio",
        {
          p_estancia: "e",
          p_nombre: "NT-proBNP",
          p_valor: "1450",
          p_unidad: "pg/mL",
          p_clave_idempotencia: "k",
        },
      ],
      [
        "fn_agregar_laboratorio",
        { p_estancia: "e", p_nombre: "ANA", p_valor: "1:160", p_tomado_en: "2026-11-30T10:00:00Z" },
      ],
      [
        "fn_corregir_laboratorio_personalizado",
        {
          p_laboratorio: "l",
          p_nombre: "NT-proBNP",
          p_valor: "1500",
          p_unidad: "pg/mL",
          p_version_leida: 1,
        },
      ],
      [
        "fn_anular_laboratorio_personalizado",
        { p_laboratorio: "l", p_motivo: "Era de otro paciente" },
      ],
      ["laboratorios_personalizados_de", { p_estancia: "e", p_incluir_anulados: false }],
      ["sugerencias_laboratorio", {}],
      ["adjuntos_de_estancia", { p_estancia: "e" }],
      [
        "fn_editar_adjunto",
        { p_adjunto: "j", p_modalidad: "rx", p_descripcion: "Cadera AP", p_version_leida: 1 },
      ],
      ["fn_anular_archivo", { p_archivo: "a", p_motivo: "Foto equivocada" }],
    ]);
  });

  it("la cuota llena tiene su propio código", () => {
    expect(errorCenso({ code: "22023", message: "límite", hint: "cuota_adjuntos" }).codigo).toBe(
      "cuota_adjuntos",
    );
    expect(
      errorCenso({ code: "22023", message: "Hb es fijo", hint: "laboratorio_fijo" }).codigo,
    ).toBe("dato_invalido");
  });

  it("la entrega que no cierra un residente es regla, no sesión vencida", () => {
    const e = errorCenso({
      code: "42501",
      message: "La entrega la cierran los residentes de la guardia",
      hint: "solo_residentes",
    });
    expect(e.codigo).toBe("regla");
    expect(e.message).toBe("La entrega la cierran los residentes de la guardia");
    expect(errorCenso({ code: "42501", message: "permission denied" }).codigo).toBe("sin_permiso");
  });

  it("capturar sin nombre elegido es regla con el mensaje de la base, no sesión vencida (0252)", () => {
    const e = errorCenso({
      code: "42501",
      message: "Elige tu nombre antes de capturar: lo que guardes queda a tu nombre",
      hint: "sin_nombre",
    });
    expect(e.codigo).toBe("regla");
    expect(e.message).toMatch(/^Elige tu nombre/);
  });

  it("egreso antes de lo ya registrado: dato inválido con el mensaje de la base (0253)", () => {
    const mensaje =
      "La hora del egreso (13:39) es anterior a lo ya registrado: salió de la unidad a las 14:39. Corrige la hora del egreso o deshaz ese registro.";
    const e = errorCenso({
      code: "22023",
      message: mensaje,
      hint: "egreso_antes_de_lo_registrado",
    });
    expect(e.codigo).toBe("dato_invalido");
    expect(e.message).toBe(mensaje);
  });

  it("la entrega de otra guardia y el relevo que cambió son regla (0187)", () => {
    const otra = errorCenso({
      code: "42501",
      message: "La entrega la cierra la Guardia A",
      hint: "otra_guardia",
    });
    expect(otra.codigo).toBe("regla");
    expect(otra.message).toBe("La entrega la cierra la Guardia A");
    expect(
      errorCenso({
        code: "P0001",
        message: "Cambió el relevo: ahora entrega la Guardia B a la Guardia C",
        hint: "relevo_cambio",
      }).codigo,
    ).toBe("regla");
  });

  it("una sola entrega por relevo y la hora de corte son regla con su mensaje (0219)", () => {
    const ya = errorCenso({
      code: "P0001",
      message: "Ya se entregó a las 07:12",
      hint: "ya_entregada",
    });
    expect(ya.codigo).toBe("regla");
    expect(ya.message).toBe("Ya se entregó a las 07:12");
    expect(
      errorCenso({
        code: "P0001",
        message: "La entrega de las 07:00 se podía cerrar hasta las 09:00; queda como no entregada",
        hint: "fuera_de_hora",
      }).codigo,
    ).toBe("regla");
  });
});

describe("alta demorada guardada con quién y cuándo (1126)", () => {
  const demoras = demorasDesdeBase([
    {
      estancia_id: "d",
      motivo: "Sin ambulancia",
      marcada_en: "2026-11-29T16:40:00Z",
      por: { id: "r", nombre: "Ana Prueba", grado: "R2" },
      zona: ZONA_HORARIA,
    },
  ]);
  it("el censo la junta a su paciente y el paso dice la espera", () => {
    const c = armarCenso(
      crudo([
        filaPrueba({
          estancia_id: "d",
          estado: "alta_demorada",
          estado_motivo: "Sin ambulancia",
          pendientes: [],
        }),
        filaPrueba({ estancia_id: "l", estado: "listo_para_alta", pendientes: [] }),
      ]),
      AHORA,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      demoras,
    );
    const [d, l] = c.pacientes;
    expect(d.demora?.por?.nombre).toBe("Ana Prueba");
    expect(d.siguientePaso).toMatchObject({
      accion: "esperar_salida",
      detalle: "la marcó R2 Ana Prueba a las 10:40",
    });
    expect(l.demora).toBeUndefined();
    expect(l.siguientePaso.accion).toBe("egresar");
  });
  it("«Resumen de piso»: solo las detenidas con causa llevan el rastro", () => {
    const hoy = {
      salidas: {
        por_egresar: [],
        prealtas: [],
        altas_detenidas: [
          {
            estancia_id: "d",
            nombre: "D",
            cama: "302",
            causa: "Sin ambulancia",
            dias_cama_perdidos: 1,
          },
          { estancia_id: "x", nombre: "X", cama: "303", causa: null, dias_cama_perdidos: 2 },
        ],
      },
    } as never;
    const r = conDemoras(hoy, demoras);
    expect(r.salidas.altas_detenidas[0].demora?.por?.grado).toBe("R2");
    expect(r.salidas.altas_detenidas[1].demora).toBeUndefined();
  });
});

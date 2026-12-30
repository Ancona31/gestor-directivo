import { describe, expect, it } from "vitest";
import { contadoresEncabezado } from "./contadores";
import { AHORA, filaPrueba, horasAntes } from "./fixtura.test-util";
import { siguientePaso } from "./siguiente-paso";
import type { OcupacionCruda, PendienteAbierto } from "./fila";

/** Lo que manda la base (app.ocupacion_servicio, 0243); aquí solo se relee. */
const oc = (o: Partial<OcupacionCruda> & { camas_censables: number | null }): OcupacionCruda => ({
  estancias_activas: 0,
  en_cama_ajena: 0,
  porcentaje: null,
  ...o,
});

describe("contadores del encabezado", () => {
  const filas = [
    filaPrueba({ cama: "1", dias_estancia: 9 }),
    filaPrueba({ cama: null, estado: "listo_para_alta" }),
    filaPrueba({ cama: "3", estado: "alta_demorada", grave: true }),
    filaPrueba({
      cama: "3",
      via_ingreso: "otro_servicio",
      estado: "listo_para_programar",
      dias_estancia: 8,
    }),
    filaPrueba({ cama: "5", estado: "prealta", prealta_hasta: horasAntes(1) }),
    filaPrueba({ cama: "6", estado: "programado" }),
  ];
  const c = contadoresEncabezado(
    filas,
    { ingresos: 4, egresos: 2, cirugiasRealizadas: 3 },
    // Lo que da la base para estas filas: 4 en cama propia, 1 ajena, 1 esperando (0243).
    oc({
      estancias_activas: 4,
      en_cama_ajena: 1,
      en_espera_cama: 1,
      camas_censables: 10,
      porcentaje: 40,
      sobreocupacion: 0,
      pacientes: 6,
      carga_real: 6,
      carga_real_pct: 60,
      camas_propias_ocupadas: 4,
      camas_propias_pct: 40,
      fuera_sin_cama: 0,
    }),
    AHORA,
  );

  it("la ocupación es la de la base: hospitalizados incluyen la cama ajena; las camas propias no", () => {
    expect(c.hospitalizados).toBe(6);
    expect(c.enCamaAjena).toBe(1);
    expect(c.enEsperaDeCama).toBe(1);
    expect(c.ocupacion).toEqual({
      ocupadas: 4,
      camas: 10,
      porcentaje: 40,
      cargaReal: 60,
      sobreocupacion: 0,
    });
  });

  it("fuera de la unidad sin cama (0191): lo dice la base", () => {
    const fuera = { salio_en: horasAntes(2) };
    const c2 = contadoresEncabezado(
      [
        filaPrueba({ cama: "1" }),
        filaPrueba({ cama: null, fuera: fuera as never }),
        filaPrueba({ cama: "2", fuera: fuera as never }),
        filaPrueba({ cama: null }),
      ],
      { ingresos: 0, egresos: 0, cirugiasRealizadas: 0 },
      oc({ estancias_activas: 2, en_espera_cama: 1, fuera_sin_cama: 1, camas_censables: 4 }),
      AHORA,
    );
    expect(c2.hospitalizados).toBe(4);
    expect(c2.fueraSinCama).toBe(1);
    expect(c2.enEsperaDeCama).toBe(1);
    expect(c2.ocupacion.ocupadas).toBe(2);
  });

  it("pendientes de egresar: listos, demorados y prealtas cumplidas", () => {
    expect(c.pendientesDeEgresar).toBe(3);
  });

  it("estancia > 7 días en número y porcentaje; el resto tal cual", () => {
    expect(c.estanciaProlongada).toEqual({ numero: 2, porcentaje: 33.3 });
    expect(c).toMatchObject({
      ingresos: 4,
      egresos: 2,
      cirugiasRealizadas: 3,
      graves: 1,
      listosParaProgramar: 1,
      programados: 1,
    });
  });

  it("sin camas censables no hay porcentaje; censo vacío no divide entre cero", () => {
    expect(
      contadoresEncabezado(
        filas,
        { ingresos: 0, egresos: 0, cirugiasRealizadas: 0 },
        oc({ estancias_activas: 4, camas_censables: null }),
        AHORA,
      ).ocupacion,
    ).toEqual({
      ocupadas: 4,
      camas: null,
      porcentaje: null,
      cargaReal: null,
      sobreocupacion: null,
    });
    expect(
      contadoresEncabezado(
        [],
        { ingresos: 0, egresos: 0, cirugiasRealizadas: 0 },
        oc({ camas_censables: 10 }),
        AHORA,
      ).estanciaProlongada,
    ).toEqual({ numero: 0, porcentaje: null });
  });
});

describe("siguiente paso: una sola acción principal (orden de nextStep de la maqueta)", () => {
  const paso = (c: Parameters<typeof filaPrueba>[0]) => siguientePaso(filaPrueba(c), AHORA);
  const pendiente = (tipo: PendienteAbierto["tipo"], descripcion: string | null = null) => ({
    id: `p-${tipo}`,
    tipo,
    descripcion,
    origen: "manual" as const,
    datos: {},
    creado_en: horasAntes(2),
    anterior_id: null,
  });
  const cirugia = {
    id: "c",
    estado: "realizada" as const,
    entrada_quirofano: horasAntes(20),
    salida_quirofano: horasAntes(18),
    sangrado_ml: 50,
    procedimiento: "Osteosíntesis",
    salida: null,
  };
  const conjunto = {
    id: "mc",
    motivo: "TEP",
    servicio: "Medicina interna",
    origen: "pasa" as const,
    desde: horasAntes(30),
  };

  it("la interconsulta que detiene cuenta como lo que falta (1507)", () => {
    const p = pendiente("interconsulta", "Cardiología");
    const protocolo = {
      listo: false,
      requiere: true,
      motivos: [
        {
          clave: "falta_valoracion",
          nivel: "amarillo",
          texto: "Falta valoración de Cardiología",
          pendiente_id: p.id,
        },
      ],
    };
    expect(paso({ estado: "recien_ingresado", pendientes: [p], protocolo })).toMatchObject({
      accion: "completar_protocolo",
      texto: "Completar protocolo · falta 1",
      detalle: "Interconsulta a Cardiología",
    });
  });
  const actualizadoHoy = {
    valor: "sigue_igual" as const,
    texto: null,
    creado_en: horasAntes(1),
    fecha_bitacora: "2026-11-29",
    hoy: true,
  };

  it("recién ingresado: completar protocolo con lo que falta", () => {
    expect(paso({})).toMatchObject({ accion: "completar_protocolo", detalle: "Falta hemoglobina" });
    expect(paso({ pendientes: [pendiente("ecg"), pendiente("vpa")] })).toMatchObject({
      accion: "completar_protocolo",
      texto: "Completar protocolo · faltan 2",
    });
  });
  it("rojo sin ser grave: resolver lo que impide operar", () => {
    expect(
      paso({
        semaforo: {
          color: "rojo",
          motivos: [{ clave: "glucosa", nivel: "rojo", texto: "Glucosa mayor de 200" }],
        },
      }),
    ).toMatchObject({ accion: "resolver_impedimento", detalle: "Glucosa mayor de 200" });
  });
  it("listo para programar en verde → programar; con protocolo pendiente → completarlo", () => {
    const verde = { color: "verde" as const, motivos: [] };
    expect(paso({ estado: "listo_para_programar", semaforo: verde }).accion).toBe("programar");
    expect(
      paso({ estado: "listo_para_programar", semaforo: verde, pendientes: [pendiente("vpo")] })
        .accion,
    ).toBe("completar_protocolo");
  });
  it("programado: espera (sin acción); con un pendiente, resolverlo", () => {
    expect(paso({ estado: "programado" })).toMatchObject({
      accion: "esperar_cirugia",
      accionable: false,
    });
    expect(paso({ estado: "programado", pendientes: [pendiente("curacion")] })).toMatchObject({
      accion: "resolver_pendientes",
      texto: "Resolver: Curación",
    });
  });
  it("operado sin salida → marcar salida, antes que lo demás", () => {
    expect(
      paso({ estado: "programado", cirugia, pendientes: [pendiente("curacion")] }),
    ).toMatchObject({ accion: "marcar_salida", detalle: "Operado · sangró 50 ml" });
  });
  it("prealta corriendo: espera; cumplida → egresar", () => {
    expect(
      paso({
        estado: "prealta",
        prealta_hasta: new Date(AHORA.getTime() + 5.5 * 3_600_000).toISOString(),
      }),
    ).toMatchObject({ accion: "esperar_prealta", detalle: "Listo para alta en 6 h" });
    expect(paso({ estado: "prealta", prealta_hasta: horasAntes(1) }).accion).toBe("egresar");
  });
  it("listo para alta (y la alta demorada automática) → egresar, aunque tenga pendientes", () => {
    expect(paso({ estado: "listo_para_alta", pendientes: [pendiente("rx_control")] }).accion).toBe(
      "egresar",
    );
  });
  it("alta demorada guardada → en espera con su causa, no egresar (p20)", () => {
    expect(paso({ estado: "alta_demorada", estado_motivo: "Sin ambulancia" })).toMatchObject({
      accion: "esperar_salida",
      texto: "En espera: sin ambulancia",
      accionable: false,
    });
    // Lo que la detiene sí es tarea: el pendiente va primero.
    expect(
      paso({
        estado: "alta_demorada",
        estado_motivo: "Sin ambulancia",
        pendientes: [pendiente("solicitar_ambulancia")],
      }),
    ).toMatchObject({ accion: "resolver_pendientes", accionable: true });
  });
  it("manejo conjunto o en evolución sin la actualización de hoy → actualizar hoy", () => {
    expect(paso({ estado: "en_evolucion", manejo_conjunto: conjunto })).toMatchObject({
      accion: "actualizar_hoy",
      detalle: "Con Medicina interna: TEP",
    });
    expect(paso({ estado: "en_evolucion", estado_motivo: "Manejo médico" })).toMatchObject({
      accion: "actualizar_hoy",
      detalle: "En evolución · Manejo médico",
    });
  });
  it("en evolución ya actualizado: pendientes o al corriente (nunca 'listo para alta')", () => {
    expect(paso({ estado: "en_evolucion", actualizacion: actualizadoHoy })).toMatchObject({
      accion: "al_corriente",
      accionable: false,
    });
    expect(
      paso({ estado: "en_evolucion", manejo_conjunto: conjunto, actualizacion: actualizadoHoy })
        .accion,
    ).toBe("al_corriente");
  });

  describe("paciente grave", () => {
    const grave = { grave: true, grave_motivo: "Tromboembolia pulmonar en manejo" };
    it("nunca ofrece egresar, marcar salida ni programar", () => {
      for (const c of [
        { estado: "listo_para_alta" as const },
        { estado: "alta_demorada" as const, estado_motivo: "Sin ambulancia" },
        { estado: "prealta" as const, prealta_hasta: horasAntes(1) },
        { estado: "programado" as const, cirugia },
        {
          estado: "listo_para_programar" as const,
          semaforo: { color: "verde" as const, motivos: [] },
        },
        { estado: "en_evolucion" as const, actualizacion: actualizadoHoy },
      ]) {
        expect(["egresar", "marcar_salida", "programar"]).not.toContain(
          paso({ ...grave, ...c }).accion,
        );
      }
    });
    it("en evolución con un pendiente y actualizado: resolverlo", () => {
      expect(
        paso({
          ...grave,
          estado: "en_evolucion",
          actualizacion: actualizadoHoy,
          pendientes: [pendiente("donadores")],
        }),
      ).toMatchObject({ accion: "resolver_pendientes", texto: "Resolver: Donadores de sangre" });
    });
    it("sin actualizar hoy: actualizar; sin nada: al corriente", () => {
      expect(paso({ ...grave, estado: "en_evolucion" }).accion).toBe("actualizar_hoy");
      expect(paso({ ...grave, estado: "listo_para_alta" })).toMatchObject({
        accion: "al_corriente",
        accionable: false,
      });
    });
  });
});

describe("ocupación con espera y sobreocupación (0243: la cuenta es de la base)", () => {
  it("4 a cargo y 1 ajena sobre 2 camas: camas propias 3 (150 %), carga real 250 %, +150", () => {
    const filas = [
      filaPrueba({ cama: "A1" }),
      filaPrueba({ cama: null }),
      filaPrueba({ cama: "B7" }),
      filaPrueba({ cama: "B8" }),
      filaPrueba({ cama: "X", via_ingreso: "otro_servicio" }),
    ];
    const c = contadoresEncabezado(
      filas,
      { ingresos: 0, egresos: 0, cirugiasRealizadas: 0 },
      oc({
        estancias_activas: 3,
        en_cama_ajena: 1,
        en_espera_cama: 1,
        camas_censables: 2,
        porcentaje: 150,
        sobreocupacion: 150,
        pacientes: 5,
        carga_real: 5,
        carga_real_pct: 250,
      }),
      AHORA,
    );
    expect(c.ocupacion).toEqual({
      ocupadas: 3,
      camas: 2,
      porcentaje: 150,
      cargaReal: 250,
      sobreocupacion: 150,
    });
    expect(c.enEsperaDeCama).toBe(1);
  });
});

describe("cama de otro servicio y Programar (0151–0152)", () => {
  it("la cama ajena se decide por cama_ajena, no por la vía de ingreso", () => {
    const filas = [
      // Llegó de otro servicio y ya regresó a una cama de Ortopedia: cuenta.
      filaPrueba({ cama: "A1", via_ingreso: "otro_servicio", cama_ajena: false }),
      // De Ortopedia que pasó a una cama de otro servicio: no cuenta; sin cama no es "en espera".
      filaPrueba({ cama: null, via_ingreso: "urgencias", cama_ajena: true }),
    ];
    const c = contadoresEncabezado(
      filas,
      { ingresos: 0, egresos: 0, cirugiasRealizadas: 0 },
      oc({ estancias_activas: 1, en_cama_ajena: 1, en_espera_cama: 0, camas_censables: 10 }),
      AHORA,
    );
    expect(c.enCamaAjena).toBe(1);
    expect(c.enEsperaDeCama).toBe(0);
    expect(c.ocupacion.ocupadas).toBe(1);
  });

  const programar = (cambios: Record<string, unknown> = {}) => ({
    pendiente_id: "pr",
    desde: horasAntes(30),
    condicion: "listo" as const,
    motivos: [],
    ahora: { cumple: true, motivos: [] },
    listo_desde: null,
    le_falta_desde: null,
    detenciones: [],
    ...cambios,
  });
  const verde = { color: "verde" as const, motivos: [] };
  const paso = (p: Record<string, unknown>) =>
    siguientePaso(
      filaPrueba({ estado: "listo_para_programar", semaforo: verde, programar: programar(p) }),
      AHORA,
    );
  it("listo espera la fecha sin pregunta; si le falta algo, «Completar protocolo» con qué", () => {
    expect(paso({})).toMatchObject({
      accion: "programar",
      texto: "Listo para programar",
      detalle: "Protocolo completo · espera la fecha",
    });
    // Material no lo saca de listo.
    expect(
      paso({
        detenciones: [
          {
            id: "d",
            motivo: "material",
            texto: null,
            desde: horasAntes(2),
            por: null,
            pendiente_id: "pm",
            bloquea: false,
            puede_deshacer: false,
          },
        ],
      }),
    ).toMatchObject({ texto: "Listo para programar" });
    expect(
      paso({
        condicion: "le_falta",
        motivos: [],
        detenciones: [
          {
            id: "d",
            motivo: "piel_infeccion",
            texto: "flictenas",
            desde: horasAntes(2),
            por: null,
            pendiente_id: "pp",
            bloquea: true,
            puede_deshacer: false,
          },
        ],
      }),
    ).toMatchObject({
      texto: "Completar protocolo",
      detalle: "Falta: Piel o infección en el sitio: flictenas",
    });
    // Lo que vence con el reloj se ve al leer, antes de la sincronización de cada hora.
    expect(
      paso({ ahora: { cumple: false, motivos: ["Laboratorios vencidos (más de 30 días)"] } }),
    ).toMatchObject({
      texto: "Completar protocolo",
      detalle: "Falta: Laboratorios vencidos (más de 30 días)",
    });
  });
});

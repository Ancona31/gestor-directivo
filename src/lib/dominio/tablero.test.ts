import { describe, expect, it } from "vitest";
import type { CensoCrudo, HoyEnElPisoCrudo } from "./censo";
import { filaPrueba } from "./censo/fixtura.test-util";
import {
  armarTablero,
  cargaPorTratante,
  cuandoCorto,
  fechaHoraCorta,
  estadoDeLaEntrega,
  textoEntregasNoHechas,
  lineaDeEntrega,
  textoAcuse,
  entregasDelTablero,
  pendientesDejadosDe,
  pendientesDelTablero,
} from "./tablero";

function hoyVacio(cambios: Partial<HoyEnElPisoCrudo> = {}): HoyEnElPisoCrudo {
  return {
    guardia: { fecha: "2026-11-30", desde: "2026-11-30T13:00:00Z", hasta: "2026-12-01T13:00:00Z" },
    generado_en: "2026-11-30T19:40:00Z",
    graves: [],
    ingresos: { total: 0, con_pendientes: 0, sin_cama: 0, lista: [] },
    cirugias_hoy: { programadas: 0, realizadas: 0, suspendidas: 0, por_operar: 0, lista: [] },
    pendientes_por_tipo: [],
    salidas: { por_egresar: [], altas_detenidas: [], prealtas: [] },
    preparar_manana: [],
    ocupacion: null,
    ...cambios,
  };
}

function censoCon(pacientes: CensoCrudo["pacientes"]): CensoCrudo {
  return {
    fecha_bitacora: "2026-11-30",
    desde: "",
    hasta: "",
    generado_en: "",
    servicio: { id: "s", nombre: "Traumatología y Ortopedia" },
    config: {},
    ocupacion: null,
    contadores_base: { ingresos: 0, egresos: 0, cirugias_realizadas: 0 },
    pacientes,
    egresos_del_dia: [],
    cirugias_dia_previo: [],
  };
}

describe("tablero del servicio", () => {
  it("servicio recién instalado: todo en cero y sin camas censables", () => {
    const t = armarTablero(hoyVacio(), censoCon([]), [], new Map());
    expect(t.ocupacion).toEqual({
      ocupadas: 0,
      censables: null,
      porcentaje: null,
      sobreocupacion: 0,
      enEspera: 0,
      enOtroServicio: 0,
      total: 0,
    });
    expect(t.graves).toEqual([]);
    expect(t.carga).toEqual([]);
    expect(t.entregas).toEqual([]);
    expect(t.pendientesAbiertos).toBe(0);
    // Los grupos fijos se ven en cero.
    expect(t.pendientes.every((p) => p.conteo === 0)).toBe(true);
    expect(t.pendientes[0].grupo).toBe("laboratorios");
  });

  it("pendientes: con cifra primero de más a menos, luego los fijos en cero sin repetir", () => {
    const hoy = hoyVacio({
      pendientes_por_tipo: [
        { grupo: "rayos_x", conteo: 2, pacientes: [] },
        { grupo: "laboratorios", conteo: 4, pacientes: [] },
        { grupo: "sangre", conteo: 1, pacientes: [] },
      ],
    });
    const p = pendientesDelTablero(hoy);
    expect(p.slice(0, 3)).toEqual([
      { grupo: "laboratorios", conteo: 4 },
      { grupo: "rayos_x", conteo: 2 },
      { grupo: "sangre", conteo: 1 },
    ]);
    expect(p.filter((x) => x.grupo === "laboratorios")).toHaveLength(1);
    expect(p.slice(3).every((x) => x.conteo === 0)).toBe(true);
  });

  it("carga por tratante cuenta pacientes y graves; sin tratante aparte", () => {
    const uno = { id: "m1", nombre: "Dr. Prueba Uno" };
    const dos = { id: "m2", nombre: "Dr. Prueba Dos" };
    const { carga, sinTratante } = cargaPorTratante(
      censoCon([
        filaPrueba({ estancia_id: "a", medico_tratante: uno, grave: true }),
        filaPrueba({ estancia_id: "b", medico_tratante: uno }),
        filaPrueba({ estancia_id: "c", medico_tratante: dos }),
        filaPrueba({ estancia_id: "d", medico_tratante: null }),
      ]),
    );
    expect(carga).toEqual([
      { id: "m1", nombre: "Dr. Prueba Uno", pacientes: 2, graves: 1 },
      { id: "m2", nombre: "Dr. Prueba Dos", pacientes: 1, graves: 0 },
    ]);
    expect(sinTratante).toBe(1);
  });

  it("ocupación, espera y otro servicio: los de la base (app.ocupacion_servicio)", () => {
    const hoy = hoyVacio({
      ocupacion: {
        estancias_activas: 26,
        en_cama_ajena: 1,
        camas_censables: 24,
        porcentaje: 108.3,
        sobreocupacion: 8.3,
        en_espera_cama: 1,
      },
    });
    const t = armarTablero(
      hoy,
      censoCon([
        filaPrueba({ estancia_id: "a", cama: null, via_ingreso: "urgencias" }),
        filaPrueba({ estancia_id: "b", cama: "MI-214", via_ingreso: "otro_servicio" }),
        filaPrueba({ estancia_id: "c", cama: "301-A" }),
      ]),
      [],
      new Map(),
    );
    expect(t.ocupacion).toMatchObject({
      ocupadas: 26,
      censables: 24,
      sobreocupacion: 8,
      enEspera: 1,
      enOtroServicio: 1,
      total: 3,
    });
  });

  it("fuera de la unidad: siguen en su cama; el umbral del jefe se mide al leer", () => {
    const fuera = (salio: string) => ({
      id: salio,
      destino: "HGZ de prueba 1",
      motivo: "estudio" as const,
      motivo_texto: null,
      salio_en: salio,
      creado_en: salio,
      cierre: null,
      cerrada_en: null,
      cierre_registrado_en: null,
      creado_por: null,
      cerrada_por: null,
    });
    const censo = censoCon([
      // generado_en de hoyVacio: 19:40Z. 9 h 10 min fuera (pasa de 8 h) y 1 h 40 min (no).
      filaPrueba({ estancia_id: "a", cama: "101", fuera: fuera("2026-11-30T10:30:00Z") }),
      filaPrueba({ estancia_id: "b", cama: "102", fuera: fuera("2026-11-30T18:00:00Z") }),
      filaPrueba({ estancia_id: "c", cama: "103" }),
    ]);
    const t = armarTablero(hoyVacio(), censo, [], new Map());
    expect(t.fuera.total).toBe(2);
    expect(t.fuera.umbralHoras).toBe(8);
    expect(t.fuera.mucho.map((m) => m.cama)).toEqual(["101"]);
    // No cambian la ocupación (siguen en su cama).
    expect(t.ocupacion.enEspera).toBe(0);
    // Con el umbral del jefe en 12 h, nadie pasa.
    const t12 = armarTablero(
      hoyVacio(),
      { ...censo, config: { fuera_alerta_horas: 12 } },
      [],
      new Map(),
    );
    expect(t12.fuera.mucho).toEqual([]);
  });

  it("fuera sin cama (0191): se cuenta aparte y no está «en espera de cama»", () => {
    const salida = {
      id: "s",
      destino: "HGZ de prueba 1",
      motivo: "estudio" as const,
      motivo_texto: null,
      salio_en: "2026-11-30T18:00:00Z",
      creado_en: "2026-11-30T18:00:00Z",
      cierre: null,
      cerrada_en: null,
      cierre_registrado_en: null,
      creado_por: null,
      cerrada_por: null,
      cama_liberada: "101",
      cama_liberada_en: "2026-11-30T18:00:00Z",
    };
    const t = armarTablero(
      // La base: 1 fuera sin cama, 1 esperando (0243).
      hoyVacio({
        ocupacion: {
          estancias_activas: 1,
          en_cama_ajena: 0,
          camas_censables: null,
          porcentaje: null,
          en_espera_cama: 1,
          fuera_sin_cama: 1,
        },
      }),
      censoCon([
        filaPrueba({ estancia_id: "a", cama: null, fuera: salida }),
        filaPrueba({ estancia_id: "b", cama: "102", fuera: { ...salida, cama_liberada: null } }),
        filaPrueba({ estancia_id: "c", cama: null }),
      ]),
      [],
      new Map(),
    );
    expect(t.fuera).toMatchObject({ total: 2, sinCama: 1 });
    expect(t.ocupacion.enEspera).toBe(1);
  });

  it("esperando cama (0193) y carga real: a cargo ÷ censables, con su desglose", () => {
    // generado_en de hoyVacio: 2026-11-30 19:40Z.
    const espera = (
      desde: string,
      detalle: string | null = null,
      lugar: "urgencias" | "recuperacion" = "urgencias",
    ) => ({ id: desde, lugar, detalle, desde });
    const censo = censoCon([
      filaPrueba({ estancia_id: "a", cama: "101" }),
      filaPrueba({ estancia_id: "b", cama: "MI-2", cama_ajena: true }),
      filaPrueba({
        estancia_id: "c",
        cama: null,
        espera_cama: espera("2026-11-30T00:40:00Z", "Pasillo 1"),
        paciente: { ...filaPrueba().paciente, nombre: "Paciente Prueba Antiguo" },
      }),
      // 0410: uno en recuperación (se cuenta aparte; el umbral del aviso es el mismo).
      filaPrueba({
        estancia_id: "d",
        cama: null,
        espera_cama: espera("2026-11-30T18:40:00Z", null, "recuperacion"),
      }),
    ]);
    // Lo que da la base para esas filas (0243): 1 propia, 1 prestada, 2 esperando.
    const t = armarTablero(
      hoyVacio({
        ocupacion: {
          estancias_activas: 1,
          en_cama_ajena: 1,
          camas_censables: 2,
          porcentaje: 50,
          sobreocupacion: 100,
          en_espera_cama: 1,
          en_espera_recuperacion: 1,
          pacientes: 4,
          carga_real: 4,
          carga_real_pct: 200,
          camas_propias_ocupadas: 1,
          camas_propias_pct: 50,
          prestadas: 1,
          fuera_de_catalogo: 0,
          fuera_sin_cama: 0,
        },
      }),
      censo,
      [],
      new Map(),
    );
    expect(t.espera).toMatchObject({
      total: 2,
      mucho: 1,
      umbralHoras: 8,
      porLugar: { urgencias: 1, recuperacion: 1, otro: 0 },
    });
    // El indicador (y la cifra «en urgencias») cuenta solo a los de urgencias.
    expect(t.ocupacion.enEspera).toBe(1);
    expect(t.espera.masAntiguo).toMatchObject({
      estanciaId: "c",
      nombre: "Paciente Prueba Antiguo",
      lugar: "URG · Pasillo 1",
    });
    expect(t.cargaReal).toEqual({
      porcentaje: 200,
      aCargo: 4,
      enPiso: 1,
      prestadas: 1,
      enUrgencias: 1,
      enRecuperacion: 1,
      enOtroLugar: 0,
      fueraSinCama: 0,
      camasPropias: { ocupadas: 1, censables: 2, porcentaje: 50 },
    });
  });

  it("reloj de cadera: cuántos lo tienen corriendo y cuántos pasaron de 48 h", () => {
    // generado_en de hoyVacio: 2026-11-30 19:40Z.
    const censo = censoCon([
      filaPrueba({ estancia_id: "a", ingreso_en: "2026-11-28T13:40:00Z" }), // 54 h: pasada
      filaPrueba({ estancia_id: "b", ingreso_en: "2026-11-30T09:40:00Z" }), // 10 h
      filaPrueba({ estancia_id: "c", meta_tiempo: null }), // sin meta
      filaPrueba({
        estancia_id: "d",
        ingreso_en: "2026-11-27T19:40:00Z",
        cirugia: { estado: "realizada", entrada_quirofano: "2026-11-28T10:00:00Z" } as never,
      }), // ya entró a quirófano: el reloj se detuvo
    ]);
    const t = armarTablero(hoyVacio(), censo, [], new Map());
    expect(t.relojCadera).toEqual({ corriendo: 2, pasados: 1, horasRojo: 48 });
  });

  it("carga real: fuera con la cama liberada no cuenta; cama fuera del catálogo, prestada", () => {
    const censo = censoCon([
      filaPrueba({ estancia_id: "a", cama: "101", cama_censable: true }),
      filaPrueba({ estancia_id: "b", cama: "Pasillo 3", cama_censable: false }),
      filaPrueba({
        estancia_id: "c",
        cama: null,
        fuera: {
          id: "f",
          destino: "HGR No. 1 (prueba)",
          motivo: "estudio",
          salio_en: "2026-11-30T18:00:00Z",
          cama_liberada: "102",
        } as never,
      }),
    ]);
    // Lo que da la base para esas filas (0243): 1 propia, 1 fuera del catálogo, 1 fuera sin cama.
    const t = armarTablero(
      hoyVacio({
        ocupacion: {
          estancias_activas: 1,
          en_cama_ajena: 0,
          camas_censables: 2,
          porcentaje: 50,
          sobreocupacion: 0,
          en_espera_cama: 0,
          pacientes: 3,
          carga_real: 2,
          carga_real_pct: 100,
          camas_propias_ocupadas: 1,
          camas_propias_pct: 50,
          fuera_de_catalogo: 1,
          fuera_sin_cama: 1,
        },
      }),
      censo,
      [],
      new Map(),
    );
    expect(t.cargaReal).toMatchObject({
      aCargo: 2,
      porcentaje: 100,
      enPiso: 1,
      prestadas: 1,
      fueraSinCama: 1,
    });
    expect(t.ocupacion.total).toBe(3);
  });

  it("entregas de guardia a guardia, la más reciente primero; quien tocó el botón no aparece", () => {
    const nombres = new Map([
      ["p4", "Dra. Prueba Cuatro"],
      ["p5", "Dr. Prueba Cinco"],
    ]);
    const e = entregasDelTablero(
      [
        // Anterior a la rotación (0093): a una persona, sin guardias. Se sigue leyendo.
        {
          entrega_por: null,
          recibe_id: "p4",
          pacientes: 9,
          secciones: {},
          entregada_en: "2026-11-30T01:05:00Z",
        },
        // De guardia a guardia (0185): sin persona que recibe; entrega_por es solo auditoría.
        {
          entrega_por: "p5",
          recibe_id: null,
          pacientes: 12,
          secciones: { ingresos: 4, altas: 3, prealtas: 0, detenidos: 1 },
          entregada_en: "2026-11-30T13:12:00Z",
          guardia_entrega: "D",
          guardia_recibe: "A",
        },
      ],
      nombres,
    );
    expect(e[0]).toEqual({
      de: "Guardia D",
      a: "Guardia A",
      porGuardia: true,
      pacientes: 12,
      secciones: 3,
      en: "2026-11-30T13:12:00Z",
      cerroQuienRecibe: false,
      acuse: "Sin acuse",
      recibida: false,
      pendientesDejados: [],
    });
    expect(JSON.stringify(e[0])).not.toContain("Prueba Cinco");
    expect(e[1]).toMatchObject({
      de: "Entrega anterior",
      a: "Dra. Prueba Cuatro",
      porGuardia: false,
    });
  });
});

describe("pendientes que deja la guardia (p3)", () => {
  it("la entrega lee su lista; lo mal formado se descarta", () => {
    const [e] = entregasDelTablero(
      [
        {
          recibe_id: null,
          pacientes: 2,
          secciones: {},
          entregada_en: "2026-12-02T13:40:00Z",
          guardia_entrega: "A",
          guardia_recibe: "B",
          pendientes_dejados: [
            {
              pendiente_id: "x1",
              cama: "12",
              nombre: "Paciente Prueba",
              texto: "Indicar ayuno · cirugía del jue 3",
              guardia: { dia: "2026-12-02", nombre: "A" },
            },
            { pendiente_id: "x2" },
            "basura",
          ],
        },
      ],
      new Map(),
    );
    expect(e.pendientesDejados).toEqual([
      {
        id: "x1",
        cama: "12",
        nombre: "Paciente Prueba",
        texto: "Indicar ayuno · cirugía del jue 3",
        guardia: "A",
      },
    ]);
    expect(pendientesDejadosDe(null)).toEqual([]);
  });
});

describe("textoAcuse (0330)", () => {
  it("«Recibida por … a las …» en la hora de Mérida, o «Sin acuse»", () => {
    expect(textoAcuse({ por: "Dra. Prueba Uno", en: "2026-12-02T13:50:00Z" })).toBe(
      "Recibida por Dra. Prueba Uno a las 07:50",
    );
    expect(textoAcuse(null)).toBe("Sin acuse");
    expect(textoAcuse(undefined)).toBe("Sin acuse");
  });
  it("el tablero dice el acuse de cada entrega", () => {
    const [e] = entregasDelTablero(
      [
        {
          recibe_id: null,
          pacientes: 3,
          secciones: {},
          entregada_en: "2026-12-02T13:40:00Z",
          guardia_entrega: "A",
          guardia_recibe: "B",
          recibida: { por: "Dr. Prueba Dos", en: "2026-12-02T13:52:00Z" },
        },
      ],
      new Map(),
    );
    expect(e).toMatchObject({ recibida: true, acuse: "Recibida por Dr. Prueba Dos a las 07:52" });
  });
});

describe("lineaDeEntrega", () => {
  it("Guardia A → Guardia B · fecha y hora de Mérida", () => {
    expect(lineaDeEntrega({ entrega: "D", recibe: "A", en: "2026-12-01T13:12:00Z" })).toBe(
      "Guardia D → Guardia A · 1 dic 07:12",
    );
    // Medianoche y fin de mes en Mérida (UTC−6).
    expect(fechaHoraCorta("2026-12-01T06:10:00Z")).toBe("1 dic 00:10");
    expect(fechaHoraCorta("2026-12-01T05:50:00Z")).toBe("30 nov 23:50");
    expect(lineaDeEntrega({ entrega: null, recibe: null, en: "2027-01-01T05:59:00Z" })).toBe(
      "31 dic 23:59",
    );
  });
});

describe("cuandoCorto", () => {
  const ahora = new Date("2026-11-30T19:40:00Z"); // 13:40 en Mérida
  it("hoy, ayer y otra fecha en hora de Mérida", () => {
    expect(cuandoCorto("2026-11-30T13:12:00Z", ahora)).toBe("hoy 07:12");
    expect(cuandoCorto("2026-11-30T01:05:00Z", ahora)).toBe("ayer 19:05");
    expect(cuandoCorto("2026-11-28T13:00:00Z", ahora)).toBe("28 nov 07:00");
  });
});

describe("estadoDeLaEntrega (0187)", () => {
  const base = {
    corte: "2026-12-01",
    entrega: { nombre: "A" },
    recibe: { nombre: "B" },
    cerrada: null,
  };
  it("pendiente: a qué guardia le toca", () => {
    const e = estadoDeLaEntrega(base, new Date("2026-12-01T12:00:00Z"));
    expect(e).toEqual({
      titulo: "Entrega de hoy",
      texto: "pendiente · la cierra la Guardia A",
      cerrada: false,
      noSeEntrego: false,
      laCierra: "A",
    });
  });
  it("pasada la hora de corte sin cerrarla: «No se entregó» (0219)", () => {
    const e = estadoDeLaEntrega({ ...base, vencida: true }, new Date("2026-12-01T16:00:00Z"));
    expect(e?.texto).toBe("No se entregó · le tocaba a la Guardia A");
    expect(e?.noSeEntrego).toBe(true);
    expect(e?.cerrada).toBe(false);
    // Si nadie de la que entregaba estuvo, le tocaba a la que recibía.
    const recibe = estadoDeLaEntrega(
      { ...base, vencida: true, cierra: "recibe" },
      new Date("2026-12-01T16:00:00Z"),
    );
    expect(recibe?.texto).toBe("No se entregó · le tocaba a la Guardia B");
  });
  it("si nadie de la que entrega estuvo, la cierra la que recibe y queda dicho (0219)", () => {
    const pendiente = estadoDeLaEntrega(
      { ...base, cierra: "recibe" },
      new Date("2026-12-01T13:00:00Z"),
    );
    expect(pendiente?.texto).toBe("pendiente · la cierra la Guardia B");
    const cerrada = estadoDeLaEntrega(
      {
        ...base,
        cierra: "recibe",
        cerrada: {
          entregada_en: "2026-12-01T13:30:00Z",
          guardia_entrega: { nombre: "A" },
          guardia_recibe: { nombre: "B" },
          cerro_quien_recibe: true,
        },
      },
      new Date("2026-12-01T14:00:00Z"),
    );
    expect(cerrada?.texto).toBe("Guardia A → Guardia B · 07:30 · la cerró quien recibía");
  });
  it("cerrada: de guardia a guardia y la hora (de Mérida)", () => {
    const e = estadoDeLaEntrega(
      {
        ...base,
        cerrada: {
          entregada_en: "2026-12-01T13:12:00Z",
          guardia_entrega: { nombre: "A" },
          guardia_recibe: { nombre: "B" },
        },
      },
      new Date("2026-12-01T14:00:00Z"),
    );
    expect(e?.titulo).toBe("Entrega de hoy");
    expect(e?.texto).toBe("Guardia A → Guardia B · 07:12");
    expect(e?.cerrada).toBe(true);
  });
  it("de 19:00 a medianoche es la de mañana; pasada la medianoche, la de hoy", () => {
    const manana = { ...base, corte: "2026-12-02" };
    expect(estadoDeLaEntrega(manana, new Date("2026-12-02T01:00:00Z"))?.titulo).toBe(
      "Entrega de mañana",
    );
    // 00:10 del 2 dic (06:10Z): el corte ya es hoy.
    expect(estadoDeLaEntrega(manana, new Date("2026-12-02T06:10:00Z"))?.titulo).toBe(
      "Entrega de hoy",
    );
    // Fin de mes: 30 nov 23:50 → la de mañana (1 dic).
    expect(estadoDeLaEntrega(base, new Date("2026-12-01T05:50:00Z"))?.titulo).toBe(
      "Entrega de mañana",
    );
  });
  it("sin guardias no dice nada", () => {
    expect(estadoDeLaEntrega(null, new Date())).toBeNull();
    expect(estadoDeLaEntrega({ ...base, entrega: null }, new Date())).toBeNull();
  });
});

describe("textoEntregasNoHechas (0222)", () => {
  const mes = { mes: "2026-12", desde: "2026-12-01", hasta: "2026-12-20" };
  it("por guardia, en el orden de la base; nada si no hubo", () => {
    expect(
      textoEntregasNoHechas({
        ...mes,
        guardias: [
          { id: "a", nombre: "A", no_hechas: 2 },
          { id: "c", nombre: "C", no_hechas: 1 },
        ],
        total: 3,
      }),
    ).toBe("Entregas no hechas este mes: Guardia A 2 · Guardia C 1");
    expect(textoEntregasNoHechas({ ...mes, guardias: [], total: 0 })).toBeNull();
    expect(textoEntregasNoHechas(null)).toBeNull();
  });
});

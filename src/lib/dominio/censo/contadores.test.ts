import { describe, expect, it } from "vitest";
import { contadoresEncabezado } from "./contadores";
import { AHORA, filaPrueba, horasAntes } from "./fixtura.test-util";
import { siguientePaso } from "./siguiente-paso";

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
    10,
    AHORA,
  );

  it("hospitalizados incluyen la cama ajena; la ocupación no", () => {
    expect(c.hospitalizados).toBe(6);
    expect(c.enCamaAjena).toBe(1);
    expect(c.enEsperaDeCama).toBe(1);
    expect(c.ocupacion).toEqual({ ocupadas: 5, camas: 10, porcentaje: 50 });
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
      contadoresEncabezado(filas, { ingresos: 0, egresos: 0, cirugiasRealizadas: 0 }, null, AHORA)
        .ocupacion,
    ).toEqual({ ocupadas: 5, camas: null, porcentaje: null });
    expect(
      contadoresEncabezado([], { ingresos: 0, egresos: 0, cirugiasRealizadas: 0 }, 10, AHORA)
        .estanciaProlongada,
    ).toEqual({ numero: 0, porcentaje: null });
  });
});

describe("siguiente paso: una sola acción principal", () => {
  const paso = (c: Parameters<typeof filaPrueba>[0]) => siguientePaso(filaPrueba(c), AHORA);

  it("recién ingresado: completar protocolo con lo primero que falta", () => {
    expect(paso({})).toMatchObject({ accion: "completar_protocolo", detalle: "Falta hemoglobina" });
  });
  it("rojo: resolver lo que impide operar", () => {
    expect(
      paso({
        semaforo: { color: "rojo", motivos: [{ clave: "grave", nivel: "rojo", texto: "Grave" }] },
      }),
    ).toMatchObject({ accion: "resolver_impedimento", detalle: "Grave" });
  });
  it("listo para programar → programar; programado → esperar (sin acción)", () => {
    expect(paso({ estado: "listo_para_programar" }).accion).toBe("programar");
    expect(paso({ estado: "programado" })).toMatchObject({
      accion: "esperar_cirugia",
      accionable: false,
    });
  });
  it("operado sin salida → marcar salida", () => {
    const cirugia = {
      id: "c",
      estado: "realizada" as const,
      entrada_quirofano: horasAntes(5),
      salida_quirofano: horasAntes(3),
      sangrado_ml: 50,
      procedimiento: "Osteosíntesis",
      salida: null,
    };
    expect(paso({ estado: "programado", cirugia }).accion).toBe("marcar_salida");
    expect(
      paso({
        estado: "en_evolucion",
        cirugia: {
          ...cirugia,
          salida: { salida: "en_evolucion", motivo: null, creado_en: horasAntes(2) },
        },
      }).accion,
    ).toBe("valorar_alta");
  });
  it("prealta: espera con horas restantes; cumplida → egresar", () => {
    expect(
      paso({
        estado: "prealta",
        prealta_hasta: new Date(AHORA.getTime() + 5.5 * 3_600_000).toISOString(),
      }),
    ).toMatchObject({ accion: "esperar_prealta", detalle: "Listo para alta en 6 h" });
    expect(paso({ estado: "prealta", prealta_hasta: horasAntes(1) }).accion).toBe("egresar");
  });
  it("listo para alta y alta demorada → egresar (con la causa)", () => {
    expect(paso({ estado: "listo_para_alta" }).accion).toBe("egresar");
    expect(paso({ estado: "alta_demorada", estado_motivo: "Sin ambulancia" })).toMatchObject({
      accion: "egresar",
      detalle: "Sin ambulancia",
    });
  });
  it("a cargo de otro servicio sin actualización de hoy: primero eso", () => {
    const a_cargo_otro_servicio = {
      pendiente_id: "p",
      motivo: "TEP",
      servicio: "Medicina interna",
      desde: horasAntes(30),
      ultima_actualizacion: null,
      actualizado_hoy: false,
    };
    expect(paso({ estado: "en_evolucion", a_cargo_otro_servicio })).toMatchObject({
      accion: "actualizar_hoy",
      detalle: "A cargo de Medicina interna",
    });
    expect(
      paso({
        estado: "en_evolucion",
        a_cargo_otro_servicio: { ...a_cargo_otro_servicio, actualizado_hoy: true },
      }).accion,
    ).toBe("valorar_alta");
  });
});

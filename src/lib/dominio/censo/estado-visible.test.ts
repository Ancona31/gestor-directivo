import { describe, expect, it } from "vitest";
import {
  altaDemoradaDesde,
  estadoDelPaciente,
  estadoGuardado,
  estadoVisible,
  normalizarConfig,
  protocoloPendiente,
  CONFIG_CENSO_FABRICA,
  ETIQUETA_ESTADO,
  ETIQUETA_ESTADO_CORTA,
} from "./index";
import { NOMBRE_GRUPO_ESTADO, ORDEN_ESTADO } from "./vista";

/** Instante inyectado: nada depende del reloj real. */
const INGRESO = "2026-12-02T18:00:00Z"; // 12:00 en Mérida
const tras = (h: number, desde = INGRESO) => new Date(Date.parse(desde) + h * 3_600_000);

describe("«Recién ingresado» caduca a las 12 h (Ángel, 3 dic)", () => {
  it("1 h, 11 h 59, 12 h 01 y 3 días del ingreso", () => {
    expect(estadoVisible("recien_ingresado", INGRESO, tras(1))).toBe("recien_ingresado");
    expect(estadoVisible("recien_ingresado", INGRESO, tras(11 + 59 / 60))).toBe("recien_ingresado");
    expect(estadoVisible("recien_ingresado", INGRESO, tras(12))).toBe("en_protocolo");
    expect(estadoVisible("recien_ingresado", INGRESO, tras(12 + 1 / 60))).toBe("en_protocolo");
    expect(estadoVisible("recien_ingresado", INGRESO, tras(72))).toBe("en_protocolo");
  });

  it("ingresó el 2 a mediodía: al empezar el 3 ya no es «recién ingresado»", () => {
    // 00:01 del 3 de diciembre en Mérida = 06:01Z.
    expect(estadoVisible("recien_ingresado", INGRESO, new Date("2026-12-03T06:01:00Z"))).toBe(
      "en_protocolo",
    );
  });

  it("los demás estados no caducan; el umbral es del servicio", () => {
    expect(estadoVisible("listo_para_programar", INGRESO, tras(72))).toBe("listo_para_programar");
    expect(estadoVisible("en_evolucion", INGRESO, tras(72))).toBe("en_evolucion");
    expect(estadoVisible("recien_ingresado", INGRESO, tras(20), 24)).toBe("recien_ingresado");
    expect(CONFIG_CENSO_FABRICA.recien_ingresado_horas).toBe(12);
    expect(normalizarConfig({ recien_ingresado_horas: 24 }).recien_ingresado_horas).toBe(24);
    expect(normalizarConfig({ recien_ingresado_horas: "6" }).recien_ingresado_horas).toBe(12);
  });

  it("listo para programar sin semáforo verde se ve recién ingresado y, pasadas 12 h, completar protocolo", () => {
    const f = {
      estado: "listo_para_programar" as const,
      prealta_hasta: null,
      ingreso_en: INGRESO,
      estado_desde: INGRESO,
      semaforo: { color: "amarillo" },
      estado_manual: false,
    };
    expect(estadoDelPaciente(f, tras(2))).toBe("recien_ingresado");
    expect(estadoDelPaciente(f, tras(13))).toBe("en_protocolo");
    expect(estadoDelPaciente({ ...f, semaforo: { color: "verde" } }, tras(13))).toBe(
      "listo_para_programar",
    );
  });

  it("textos, orden y lo que se manda a la base", () => {
    expect(ETIQUETA_ESTADO.en_protocolo).toBe("Completar protocolo");
    expect(ETIQUETA_ESTADO_CORTA.en_protocolo).toBe("En protocolo");
    expect(NOMBRE_GRUPO_ESTADO.en_protocolo).toBe("Completar protocolo");
    expect(ORDEN_ESTADO.slice(0, 3)).toEqual([
      "recien_ingresado",
      "en_protocolo",
      "listo_para_programar",
    ]);
    expect(estadoGuardado("en_protocolo")).toBe("recien_ingresado");
    expect(estadoGuardado("programado")).toBe("programado");
  });
});

describe("alta demorada automática a las 24 h de listo para alta (0422)", () => {
  const listo = {
    estado: "listo_para_alta" as const,
    estado_desde: INGRESO,
    prealta_hasta: null,
    ingreso_en: "2026-11-28T18:00:00Z",
  };
  it("23 h 59 sigue listo; 24 h 01 es alta demorada", () => {
    expect(estadoDelPaciente(listo, tras(23 + 59 / 60))).toBe("listo_para_alta");
    expect(estadoDelPaciente(listo, tras(24 + 1 / 60))).toBe("alta_demorada");
    expect(altaDemoradaDesde(listo, tras(30))?.toISOString()).toBe(tras(24).toISOString());
    expect(altaDemoradaDesde(listo, tras(23))).toBeNull();
    // Umbral del servicio (alerta_listo_alta_dias = 2 → 48 h).
    expect(estadoDelPaciente(listo, tras(30), 12, 48)).toBe("listo_para_alta");
  });
  it("la prealta vencida cuenta desde que venció", () => {
    const prealta = {
      estado: "prealta" as const,
      estado_desde: "2026-12-01T18:00:00Z",
      prealta_hasta: INGRESO,
      ingreso_en: "2026-11-30T18:00:00Z",
    };
    expect(estadoDelPaciente(prealta, tras(-1))).toBe("prealta");
    expect(estadoDelPaciente(prealta, tras(23 + 59 / 60))).toBe("listo_para_alta");
    expect(estadoDelPaciente(prealta, tras(24 + 1 / 60))).toBe("alta_demorada");
  });
});

describe("protocolo pendiente (candado de alta, 0421)", () => {
  it("sin cirugía realizada y con algún pendiente del protocolo abierto", () => {
    const ecg = [{ tipo: "ecg" as const }];
    expect(protocoloPendiente({ cirugia: null, pendientes: ecg })).toBe(true);
    expect(protocoloPendiente({ cirugia: { estado: "realizada" }, pendientes: ecg })).toBe(false);
    expect(protocoloPendiente({ cirugia: null, pendientes: [{ tipo: "curacion" as const }] })).toBe(
      false,
    );
  });
});

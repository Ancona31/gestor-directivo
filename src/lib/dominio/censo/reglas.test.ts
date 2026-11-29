import { describe, expect, it } from "vitest";
import {
  alertaTiempoEnEstado,
  alertasLaboratorio,
  avisoHbAlProgramar,
  diasCamaPerdidos,
  estadoEfectivo,
  estanciaProlongada,
  labEnRojo,
  relojMeta,
  requiereTsh,
  requiereValoraciones,
  sugerirHbPosquirurgica,
} from "./reglas";

const ahora = new Date("2026-11-29T18:00:00Z");
const horasAntes = (h: number) => new Date(ahora.getTime() - h * 3_600_000).toISOString();
const lab = (valor: number, tomado_en = horasAntes(1)) => ({
  valor,
  tomado_en,
  contexto: "prequirurgico" as const,
  laboratorio_id: "l",
});

describe("valoraciones y TSH", () => {
  it("más de 45 años o alguna comorbilidad", () => {
    expect(requiereValoraciones(45, [])).toBe(false);
    expect(requiereValoraciones(46, [])).toBe(true);
    expect(requiereValoraciones(20, ["otra"])).toBe(true);
  });
  it("tiroides sin TSH → tomar TSH", () => {
    expect(requiereTsh(["tiroides"], null)).toBe(true);
    expect(requiereTsh(["tiroides"], 2.1)).toBe(false);
    expect(requiereTsh(["diabetes"], null)).toBe(false);
  });
});

describe("alertas de laboratorio", () => {
  it("Hb prequirúrgica < 10: solo rojo", () => {
    expect(alertasLaboratorio({ hb: { valor: 9, contexto: "prequirurgico" } })).toEqual([
      { clave: "hb_baja", estudio: "hb", nivel: "rojo", texto: "Hb menor de 10 g/dL" },
    ]);
  });
  it("Hb posquirúrgica < 10: rojo; < 8: además valorar transfusión", () => {
    expect(
      alertasLaboratorio({ hb: { valor: 9, contexto: "posquirurgico" } }).map((a) => a.clave),
    ).toEqual(["hb_posquirurgica_baja"]);
    expect(
      alertasLaboratorio({ hb: { valor: 7.9, contexto: "posquirurgico" } }).map((a) => a.clave),
    ).toEqual(["hb_posquirurgica_baja", "valorar_transfusion"]);
    expect(alertasLaboratorio({ hb: { valor: 8, contexto: "posquirurgico" } })).toHaveLength(1);
    expect(alertasLaboratorio({ hb: { valor: 7, contexto: "prequirurgico" } })).toHaveLength(1);
  });
  it("TP > 15, plaquetas < 150,000, glucosa > 200; TSH sin corte", () => {
    expect(
      alertasLaboratorio({
        tp: { valor: 16 },
        plaquetas: { valor: 100_000 },
        glucosa: { valor: 250 },
        tsh: { valor: 40 },
      }).map((a) => a.clave),
    ).toEqual(["tp_prolongado", "plaquetas_bajas", "glucosa_no_operable"]);
    expect(
      alertasLaboratorio({
        tp: { valor: 15 },
        plaquetas: { valor: 150_000 },
        glucosa: { valor: 200 },
      }),
    ).toEqual([]);
    expect(labEnRojo("tsh", 99)).toBe(false);
    expect(labEnRojo("hb", 9.9)).toBe(true);
    expect(labEnRojo("tp", 9)).toBe(false);
  });
  it("Hb < 10 al programar: aviso no bloqueante", () => {
    expect(avisoHbAlProgramar(9.8)).toMatch(/menor de 10.*riesgo alto de suspensión/);
    expect(avisoHbAlProgramar(10)).toBeNull();
    expect(avisoHbAlProgramar(null)).toBeNull();
  });
});

describe("Hb posquirúrgica sugerida", () => {
  const fin = horasAntes(3);
  it("sangrado > 100 ml sin Hb posterior a la cirugía", () => {
    expect(sugerirHbPosquirurgica(101, fin, { hb: null })).toBe(true);
    expect(sugerirHbPosquirurgica(101, fin, { hb: lab(11, horasAntes(5)) })).toBe(true);
    expect(sugerirHbPosquirurgica(101, fin, { hb: lab(11, horasAntes(1)) })).toBe(false);
    expect(sugerirHbPosquirurgica(100, fin, { hb: null })).toBe(false);
    expect(sugerirHbPosquirurgica(null, fin, { hb: null })).toBe(false);
  });
});

describe("reloj de cadera desde el ingreso a piso", () => {
  const meta = { nombre: "Fractura de cadera", horas_amarillo: 24, horas_rojo: 48 };
  it("verde, amarillo a las 24 h y rojo a las 48 h", () => {
    expect(relojMeta(meta, horasAntes(23.9), ahora)?.nivel).toBe("verde");
    expect(relojMeta(meta, horasAntes(24), ahora)?.nivel).toBe("amarillo");
    expect(relojMeta(meta, horasAntes(48), ahora)).toMatchObject({
      nivel: "rojo",
      horas: 48,
      detenido: false,
    });
  });
  it("se detiene al entrar a quirófano; sin meta, sin reloj", () => {
    expect(relojMeta(meta, horasAntes(60), ahora, horasAntes(40))).toMatchObject({
      horas: 20,
      nivel: "verde",
      detenido: true,
    });
    expect(relojMeta(null, horasAntes(60), ahora)).toBeNull();
  });
});

describe("estado efectivo y tiempo en estado", () => {
  it("prealta con 24 h cumplidas se ve como listo para alta", () => {
    expect(estadoEfectivo("prealta", horasAntes(0.1), ahora)).toBe("listo_para_alta");
    expect(estadoEfectivo("prealta", new Date(ahora.getTime() + 60_000).toISOString(), ahora)).toBe(
      "prealta",
    );
    expect(estadoEfectivo("en_evolucion", null, ahora)).toBe("en_evolucion");
  });
  it("parpadea en listo para alta > 1 día y en evolución > 3 días", () => {
    expect(alertaTiempoEnEstado("listo_para_alta", horasAntes(24), ahora)).toBeNull();
    expect(alertaTiempoEnEstado("listo_para_alta", horasAntes(25), ahora)).toBe(
      "listo_para_alta_prolongado",
    );
    expect(alertaTiempoEnEstado("en_evolucion", horasAntes(73), ahora)).toBe(
      "en_evolucion_prolongado",
    );
    expect(alertaTiempoEnEstado("programado", horasAntes(500), ahora)).toBeNull();
  });
  it("estancia prolongada > 7 días y días-cama perdidos", () => {
    expect(estanciaProlongada(7)).toBe(false);
    expect(estanciaProlongada(8)).toBe(true);
    expect(diasCamaPerdidos(36)).toBe(1.5);
    expect(diasCamaPerdidos(null)).toBe(0);
  });
});

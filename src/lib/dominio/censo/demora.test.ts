import { describe, expect, it } from "vitest";
import { ZONA_HORARIA } from "../fechas";
import { AHORA, filaPrueba } from "./fixtura.test-util";
import {
  ambulanciaPedida,
  causaDeDemora,
  demorasDesdeBase,
  consultaDelEgreso,
  esSinAmbulancia,
  lineaDeDemora,
  quienYCuandoDemora,
  rutaYaSeFue,
  textoEnEspera,
} from "./demora";
import { siguientePaso } from "./siguiente-paso";
import {
  CAUSAS_ALTA_DEMORADA,
  planEgreso,
  preguntaAmbulancia,
  type ContextoEgreso,
} from "./salidas";

// AHORA = 2026-11-29 18:00 UTC = 12:00 en Mérida.
const ZONA = ZONA_HORARIA;
const crudo = [
  {
    estancia_id: "e1",
    motivo: "Sin ambulancia para traslado",
    marcada_en: "2026-11-29T16:40:00Z",
    por: { id: "r2", nombre: "Ana Prueba", grado: "R2" },
    ambulancia_pedida_en: "2026-11-29T16:50:00Z",
    ambulancia_pedida_por: { id: "r1", nombre: "Beto Prueba", grado: null },
    zona: ZONA,
  },
  {
    estancia_id: "e2",
    motivo: "Papeleo",
    marcada_en: "2026-11-28T20:05:00Z",
    por: null,
    zona: ZONA,
  },
  { motivo: "sin estancia" },
];

describe("causa de la demora: un solo texto de ambulancia (1126)", () => {
  it("los dos textos de ambulancia son la misma causa", () => {
    expect(esSinAmbulancia("Sin ambulancia")).toBe(true);
    expect(esSinAmbulancia(" Sin ambulancia para traslado ")).toBe(true);
    expect(esSinAmbulancia("Papeleo")).toBe(false);
    expect(causaDeDemora("Sin ambulancia para traslado")).toBe("Sin ambulancia");
    expect(causaDeDemora("Familiar no llega")).toBe("Familiar no llega");
    expect(causaDeDemora("  ")).toBeNull();
    // El embudo escribe el mismo texto que el egreso.
    expect(CAUSAS_ALTA_DEMORADA[0].valor).toBe("Sin ambulancia");
  });
  it("«En espera: …» con la causa en minúscula", () => {
    expect(textoEnEspera("Sin ambulancia para traslado")).toBe("En espera: sin ambulancia");
    expect(textoEnEspera("Familiar no llega")).toBe("En espera: familiar no llega");
    expect(textoEnEspera(null)).toBe("En espera");
  });
});

describe("quién y cuándo", () => {
  const m = demorasDesdeBase(crudo);
  it("lee lo que manda la base y omite lo que no entiende", () => {
    expect([...m.keys()]).toEqual(["e1", "e2"]);
    expect(m.get("e1")?.por).toEqual({ id: "r2", nombre: "Ana Prueba", grado: "R2" });
    expect(demorasDesdeBase(null).size).toBe(0);
  });
  it("hoy «a las», otro día con su día; con o sin quién", () => {
    expect(quienYCuandoDemora(m.get("e1")!, AHORA)).toBe("la marcó R2 Ana Prueba a las 10:40");
    expect(quienYCuandoDemora(m.get("e2")!, AHORA)).toBe("marcada ayer 14:05");
    expect(ambulanciaPedida(m.get("e1")!, AHORA)).toBe(
      "Ambulancia pedida por Beto Prueba a las 10:50",
    );
    expect(ambulanciaPedida(m.get("e2")!, AHORA)).toBeNull();
    expect(lineaDeDemora("Sin ambulancia para traslado", m.get("e1"), AHORA)).toBe(
      "Sin ambulancia · la marcó R2 Ana Prueba a las 10:40",
    );
    expect(lineaDeDemora("Papeleo", null, AHORA)).toBe("Papeleo");
  });
  it("los enlaces al egreso del paciente se reconocen, con lo que piden; los demás no", () => {
    expect(consultaDelEgreso(rutaYaSeFue("e1"), "e1")).toBe("se_fue=1&estancia=e1");
    expect(consultaDelEgreso("/censo/e1/egreso", "e1")).toBe("estancia=e1");
    expect(consultaDelEgreso("/censo/e2/egreso", "e1")).toBeNull();
    expect(consultaDelEgreso("/censo/e1/alta-demorada", "e1")).toBeNull();
  });
  it("«Ya se fue» lleva al egreso con la ambulancia ya contestada", () => {
    expect(rutaYaSeFue("e1")).toBe("/censo/e1/egreso?se_fue=1");
    const c: ContextoEgreso = {
      estado: "alta_demorada",
      ambulanciaSugerida: false,
      diagnostico: "x",
      pendientes: [],
    };
    const a = { tipo: "alta", medio: "ambulancia" };
    expect(preguntaAmbulancia(a, c)).toBe(true);
    expect(preguntaAmbulancia(a, { yaSeFue: true })).toBe(false);
    expect(planEgreso(a, { ...c, yaSeFue: true }).ambulancia).toBe("disponible");
    expect(planEgreso({ ...a, medio: "propios_medios" }, { ...c, yaSeFue: true }).ambulancia).toBe(
      undefined,
    );
  });
});

describe("siguientePaso de la alta demorada guardada (p20)", () => {
  it("en espera, no accionable, con causa, quién y cuándo", () => {
    const f = filaPrueba({
      estado: "alta_demorada",
      estado_motivo: "Sin ambulancia",
      pendientes: [],
      demora: demorasDesdeBase(crudo).get("e1"),
    });
    expect(siguientePaso(f, AHORA)).toEqual({
      accion: "esperar_salida",
      texto: "En espera: sin ambulancia",
      detalle: "la marcó R2 Ana Prueba a las 10:40",
      accionable: false,
    });
  });
  it("sin la lectura del rastro, la causa sola; grave también espera", () => {
    const f = filaPrueba({ estado: "alta_demorada", estado_motivo: "Papeleo", pendientes: [] });
    expect(siguientePaso(f, AHORA)).toMatchObject({
      accion: "esperar_salida",
      texto: "En espera: papeleo",
      detalle: null,
    });
    expect(siguientePaso({ ...f, grave: true }, AHORA).accion).toBe("esperar_salida");
  });
  it("listo para alta (también la demorada automática) sigue en «Egresar»", () => {
    const f = filaPrueba({ estado: "listo_para_alta", estado_motivo: null, pendientes: [] });
    expect(siguientePaso(f, AHORA)).toMatchObject({ accion: "egresar", accionable: true });
  });
});

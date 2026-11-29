import { describe, expect, it } from "vitest";
import {
  avanzar,
  deserializarEstado,
  esFechaValida,
  irAPaso,
  limpiarRespuestas,
  pasosVisibles,
  progreso,
  responder,
  retroceder,
  serializarEstado,
  validarPaso,
  type EstadoEmbudo,
  type PasoEmbudo,
} from "./embudo-logica";

const pasos: PasoEmbudo[] = [
  {
    id: "turno",
    tipo: "unica",
    pregunta: "¿Qué turno?",
    opciones: [
      { valor: "m", etiqueta: "Matutino" },
      { valor: "v", etiqueta: "Vespertino" },
    ],
  },
  { id: "edad", tipo: "numero", pregunta: "Edad de prueba", minimo: 0, maximo: 120 },
  {
    id: "valoracion",
    tipo: "unica",
    pregunta: "¿Tiene valoración?",
    opciones: [
      { valor: "si", etiqueta: "Sí" },
      { valor: "no", etiqueta: "No" },
    ],
    mostrarSi: (r) => Number(r.edad) > 45,
  },
  {
    id: "extras",
    tipo: "multiple",
    pregunta: "Extras",
    opciones: [
      { valor: "a", etiqueta: "A" },
      { valor: "b", etiqueta: "B" },
    ],
    obligatorio: false,
  },
  { id: "nota", tipo: "texto", pregunta: "Nota" },
];

const vacio: EstadoEmbudo = { indice: 0, respuestas: {} };

describe("validarPaso", () => {
  it("exige respuesta en pasos obligatorios", () => {
    expect(validarPaso(pasos[0], undefined)).toBe("Elige una opción.");
    expect(validarPaso(pasos[4], "   ")).toBe("Este dato es obligatorio.");
    expect(validarPaso(pasos[3], [])).toBeNull();
  });

  it("rechaza opciones que no existen", () => {
    expect(validarPaso(pasos[0], "x")).not.toBeNull();
    expect(validarPaso(pasos[0], "m")).toBeNull();
  });

  it("valida números con rango y acepta coma decimal", () => {
    expect(validarPaso(pasos[1], "abc")).toBe("Escribe un número.");
    expect(validarPaso(pasos[1], "130")).toBe("Debe ser como máximo 120.");
    expect(validarPaso(pasos[1], "-1")).toBe("Debe ser al menos 0.");
    expect(validarPaso(pasos[1], "40,5")).toBe("Escribe un número entero.");
    expect(validarPaso(pasos[1], "40")).toBeNull();
  });
});

describe("navegación", () => {
  it("no avanza si el paso es inválido y devuelve el error", () => {
    const r = avanzar(pasos, vacio);
    expect(r.estado.indice).toBe(0);
    expect(r.error).toBe("Elige una opción.");
  });

  it("avanza, retrocede y no baja de cero", () => {
    let e = responder(vacio, "turno", "m");
    e = avanzar(pasos, e).estado;
    expect(e.indice).toBe(1);
    e = retroceder(e);
    expect(e.indice).toBe(0);
    expect(retroceder(e).indice).toBe(0);
    expect(e.respuestas.turno).toBe("m");
  });

  it("salta pasos condicionales según las respuestas", () => {
    expect(pasosVisibles(pasos, { edad: "30" }).map((p) => p.id)).toEqual([
      "turno",
      "edad",
      "extras",
      "nota",
    ]);
    expect(pasosVisibles(pasos, { edad: "60" }).map((p) => p.id)).toContain("valoracion");
  });

  it("llega al resumen tras el último paso y el progreso es 100 %", () => {
    let e: EstadoEmbudo = { indice: 0, respuestas: { turno: "v", edad: "30", nota: "ok" } };
    for (let i = 0; i < 4; i++) e = avanzar(pasos, e).estado;
    expect(e.indice).toBe(4);
    expect(progreso(e, 4)).toBe(1);
    expect(avanzar(pasos, e).estado.indice).toBe(4);
  });

  it("irAPaso salta al paso pedido y ignora ids desconocidos", () => {
    const e: EstadoEmbudo = { indice: 4, respuestas: { edad: "30" } };
    expect(irAPaso(pasos, e, "edad").indice).toBe(1);
    expect(irAPaso(pasos, e, "nada").indice).toBe(4);
  });

  it("limpia respuestas de pasos que dejaron de verse", () => {
    expect(limpiarRespuestas(pasos, { edad: "30", valoracion: "si", turno: "m" })).toEqual({
      edad: "30",
      turno: "m",
    });
  });
});

describe("guardado en sessionStorage", () => {
  it("ida y vuelta", () => {
    const e: EstadoEmbudo = { indice: 2, respuestas: { turno: "m", edad: "30", extras: ["a"] } };
    expect(deserializarEstado(serializarEstado(e), pasos)).toEqual(e);
  });

  it("tolera basura y versiones desconocidas", () => {
    expect(deserializarEstado(null, pasos)).toBeNull();
    expect(deserializarEstado("{no es json", pasos)).toBeNull();
    expect(deserializarEstado('"texto"', pasos)).toBeNull();
    expect(deserializarEstado('{"v":99,"indice":0,"respuestas":{}}', pasos)).toBeNull();
  });

  it("descarta claves desconocidas y tipos equivocados", () => {
    const texto = JSON.stringify({
      v: 1,
      indice: 0,
      respuestas: { turno: ["m"], edad: "30", intruso: "x", extras: [1] },
    });
    expect(deserializarEstado(texto, pasos)).toEqual({ indice: 0, respuestas: { edad: "30" } });
  });

  it("no deja el índice más allá del primer paso sin responder", () => {
    const texto = JSON.stringify({ v: 1, indice: 9, respuestas: { turno: "m" } });
    expect(deserializarEstado(texto, pasos)?.indice).toBe(1);
  });
});

describe("paso de fecha", () => {
  const desde: PasoEmbudo = { id: "desde", tipo: "fecha", pregunta: "¿Desde cuándo?" };
  const hasta: PasoEmbudo = {
    id: "hasta",
    tipo: "fecha",
    pregunta: "¿Hasta cuándo?",
    minimo: (r) => (typeof r.desde === "string" ? r.desde : undefined),
    maximo: "2030-12-31",
  };

  it("acepta fechas reales AAAA-MM-DD y rechaza el resto", () => {
    expect(esFechaValida("2026-12-01")).toBe(true);
    expect(esFechaValida("2028-02-29")).toBe(true);
    expect(esFechaValida("2026-02-29")).toBe(false);
    expect(esFechaValida("2026-13-01")).toBe(false);
    expect(esFechaValida("01/12/2026")).toBe(false);
    expect(validarPaso(desde, undefined)).toBe("Este dato es obligatorio.");
    expect(validarPaso(desde, "pronto")).toBe("Elige una fecha.");
    expect(validarPaso(desde, "2026-12-01")).toBeNull();
  });

  it("respeta el mínimo que depende de otra respuesta y el máximo", () => {
    expect(validarPaso(hasta, "2026-11-30", { desde: "2026-12-01" })).toBe(
      "La fecha no puede ser anterior a la de inicio.",
    );
    expect(validarPaso(hasta, "2026-12-01", { desde: "2026-12-01" })).toBeNull();
    expect(validarPaso(hasta, "2031-01-01", { desde: "2026-12-01" })).toBe(
      "La fecha está fuera del rango.",
    );
  });

  it("avanzar valida contra las demás respuestas", () => {
    const r = avanzar([desde, hasta], {
      indice: 1,
      respuestas: { desde: "2026-12-10", hasta: "2026-12-01" },
    });
    expect(r.error).toBe("La fecha no puede ser anterior a la de inicio.");
    expect(r.estado.indice).toBe(1);
  });
});

import { describe, expect, it } from "vitest";
import {
  conCodigo,
  conLoPlaneado,
  defuncionEn,
  datosCierre,
  datosNoRealizada,
  estadoInicial,
  faltaSale,
  faltan,
  faltanEnCorto,
  motivoDeSalida,
  pideHb,
  preguntaDe,
  salioComoSePlaneo,
  sangradoMl,
  textoFalta,
  todoLoPedido,
  type EstadoCierre,
} from "./cierre";

const base = () =>
  estadoInicial({
    inicio: "2026-12-11T14:00:00Z",
    fin: "2026-12-11T16:00:00Z",
    cirujanoId: "c1",
    mayor: true,
    material: [{ clave: null, descripcion: "DHS", cantidad: 1 }],
    ahora: Date.parse("2026-12-11T20:00:00Z"),
  });

/** El caso normal: (Sí ya puesto) · Sí · No · 200 ml · herida · Usé todo · Guardar. */
const normal = (): EstadoCierre => {
  const e = base();
  e.realizada = true;
  e.planeada = true;
  e.complicaciones = false;
  e.sangrado = 200;
  e.herida = "contaminada";
  e.material = e.material.map((m) => ({ ...m, usado: true }));
  return e;
};

/** Consulta externa: lo de la solicitud viene contestado (Ángel, 23-dic). */
describe("¿A dónde va? (consulta externa)", () => {
  const externa = (destino: "interna" | "casa" | null | undefined) => {
    const i = estadoInicial({
      inicio: "2026-12-11T14:00:00Z",
      fin: "2026-12-11T16:00:00Z",
      cirujanoId: "c1",
      mayor: true,
      material: [],
      ahora: Date.parse("2026-12-11T20:00:00Z"),
      destino,
      zona: "America/Mexico_City",
    });
    return {
      ...normal(),
      pideDestino: i.pideDestino,
      destino: i.destino,
      como: i.como,
      zona: i.zona,
    };
  };

  it("cero toques en el caso normal: se manda lo de la solicitud", () => {
    expect(faltan(externa("interna"))).toEqual([]);
    expect(datosCierre(externa("interna"))).toMatchObject({
      destino: "interna",
      como: "en_evolucion",
      defuncion_en: null,
    });
    expect(datosCierre(externa("casa"))).toMatchObject({ destino: "casa", como: null });
  });

  it("al internado no se le pregunta ni se manda", () => {
    expect(faltan(externa(undefined))).toEqual([]);
    expect(datosCierre(externa(undefined))).not.toHaveProperty("destino");
  });

  it("cierre tardío: se pregunta", () => {
    expect(faltan(externa(null))).toEqual(["a dónde va"]);
    expect(textoFalta(externa(null))).toBe("Falta: ¿A dónde va?");
  });

  it("falleció: pide la hora y la ubica desde que entró, en la zona de la unidad", () => {
    const e: EstadoCierre = { ...externa("interna"), destino: "defuncion" };
    expect(faltan(e)).toEqual(["hora de la defunción"]);
    // Entró a las 08:00 de la Ciudad de México (14:00Z).
    e.horaDefuncion = "09:32";
    expect(faltan(e)).toEqual([]);
    expect(datosCierre(e)).toMatchObject({
      destino: "defuncion",
      defuncion_en: "2026-12-11T15:32:00.000Z",
    });
    // Cruza la medianoche; y la misma hora de la entrada no queda antes de ella.
    expect(new Date(defuncionEn({ ...e, horaDefuncion: "00:10" })!).toISOString()).toBe(
      "2026-12-12T06:10:00.000Z",
    );
    const entrada = Date.parse("2026-12-11T14:00:40Z");
    expect(defuncionEn({ ...e, entrada, horaDefuncion: "08:00" })).toBe(entrada);
    expect(defuncionEn({ ...e, horaDefuncion: "9:3" })).toBeNull();
  });
});

describe("formulario de cierre", () => {
  it("arranca sin tipo de herida (nunca precargado), con horas, cirujano y mayor puestos", () => {
    const e = base();
    expect(e.herida).toBeNull();
    expect(new Date(e.entrada).toISOString()).toBe("2026-12-11T14:00:00.000Z");
    expect(new Date(e.salida).toISOString()).toBe("2026-12-11T16:00:00.000Z");
    expect(e.cirujanoId).toBe("c1");
    expect(e.mayor).toBe(true);
    expect(e.material[0]).toMatchObject({
      descripcion: "DHS",
      pedido: 1,
      cantidad: 1,
      usado: false,
    });
  });

  it("«¿Se operó?» viene en Sí cuando ya es su día; antes de su día, sin contestar", () => {
    expect(base().realizada).toBeNull();
    const hoy = estadoInicial({
      inicio: null,
      fin: null,
      cirujanoId: null,
      mayor: false,
      material: [],
      ahora: Date.parse("2026-12-11T20:00:00Z"),
      cerrable: true,
    });
    expect(hoy.realizada).toBe(true);
    // Lo demás sigue sin contestar: la herida nunca viene marcada.
    expect(faltan(hoy)).toEqual([
      "cirugía realizada",
      "complicaciones",
      "sangrado",
      "quién operó",
      "tipo de herida",
    ]);
  });

  it("sin programación (urgencia) las horas arrancan de ahora", () => {
    const e = estadoInicial({
      inicio: null,
      fin: null,
      cirujanoId: null,
      mayor: false,
      material: [],
      ahora: Date.parse("2026-12-11T20:02:00Z"),
    });
    expect(new Date(e.salida).toISOString()).toBe("2026-12-11T20:00:00.000Z");
    expect(e.salida - e.entrada).toBe(2 * 3600_000);
  });

  it("dice lo que falta, en orden; la herida es obligatoria", () => {
    expect(faltan(base())).toEqual(["si se operó"]);
    const e = normal();
    expect(faltan(e)).toEqual([]);
    expect(faltan({ ...e, herida: null })).toEqual(["tipo de herida"]);
    expect(faltan({ ...e, planeada: false })).toEqual(["cirugía realizada"]);
    expect(
      faltan({ ...e, planeada: false, realizadaCie9: { codigo: "79.35", texto: "RAFI fémur" } }),
    ).toEqual([]);
    // 1136: sin complemento, o con solo el nombre oficial, falta (con «sí, fue la planeada», nada).
    expect(
      faltan({ ...e, planeada: false, realizadaCie9: { codigo: "79.35", texto: "" } }),
    ).toEqual(["complemento de la cirugía realizada"]);
    expect(
      faltan({
        ...e,
        planeada: false,
        realizadaCie9: { codigo: "79.35", texto: "rafi femur", descripcion: "RAFI fémur" },
      }),
    ).toEqual(["complemento de la cirugía realizada"]);
    expect(faltan({ ...e, complicaciones: true })).toEqual(["complicaciones"]);
    expect(faltan({ ...e, sangrado: "otro", sangradoOtro: "" })).toEqual(["sangrado"]);
    expect(faltan({ ...e, material: e.material.map((m) => ({ ...m, usado: false })) })).toEqual([
      "material usado",
    ]);
    expect(faltan({ ...e, salida: e.entrada })).toEqual(["horas"]);
    // 1241: quién operó es obligatorio; suspender o cancelar no lo pide.
    expect(faltan({ ...e, cirujanoId: null })).toEqual(["quién operó"]);
    expect(textoFalta({ ...e, cirujanoId: null })).toBe("Falta: Quién operó");
    expect(
      faltan({
        ...e,
        cirujanoId: null,
        realizada: false,
        tipo: "suspendida",
        causa: "falta_insumos",
      }),
    ).toEqual([]);
  });

  it("no realizada: suspendida o cancelada y su causa de la lista de su tipo", () => {
    const e = { ...base(), realizada: false };
    expect(faltan(e)).toEqual(["suspendida o cancelada"]);
    expect(faltan({ ...e, tipo: "suspendida" })).toEqual(["la causa"]);
    expect(faltan({ ...e, tipo: "suspendida", causa: "negativa_paciente" })).toEqual(["la causa"]);
    expect(faltan({ ...e, tipo: "suspendida", causa: "falta_insumos" })).toEqual([]);
    expect(faltan({ ...e, tipo: "cancelada", causa: "negativa_paciente" })).toEqual([]);
    expect(
      datosNoRealizada({ ...e, tipo: "suspendida", causa: "falta_insumos", nota: " brocas " }),
    ).toEqual({ tipo: "suspendida", causa: "falta_insumos", detalle: null, queFalta: "brocas" });
  });

  it("Hb de control solo si pasa de 100 ml", () => {
    expect(pideHb(100)).toBe(false);
    expect(pideHb(101)).toBe(true);
    expect(pideHb(null)).toBe(false);
    expect(sangradoMl({ ...normal(), sangrado: "otro", sangradoOtro: "150" })).toBe(150);
    expect(sangradoMl({ ...normal(), sangrado: "otro", sangradoOtro: "1.5" })).toBeNull();
  });

  it("internado: «¿Cómo sale?» obligatorio; en evolución, por qué; el médico de base, con razón", () => {
    const e: EstadoCierre = { ...normal(), internado: true };
    expect(base().internado).toBe(false);
    expect(faltan(normal())).toEqual([]);
    expect(faltan(e)).toEqual(["cómo sale"]);
    expect(faltan({ ...e, sale: "prealta" })).toEqual([]);
    expect(faltan({ ...e, sale: "en_evolucion" })).toEqual(["por qué sigue en evolución"]);
    expect(faltan({ ...e, sale: "en_evolucion", razon: "se_agravo" })).toEqual([]);
    expect(
      faltan({ ...e, sale: "en_evolucion", razon: "peticion_base", razonTexto: "  " }),
    ).toEqual(["por qué sigue en evolución"]);
    const d = datosCierre({
      ...e,
      sale: "en_evolucion",
      razon: "peticion_base",
      razonTexto: " Vigilar el colgajo ",
    });
    expect(d).toMatchObject({
      sale: "en_evolucion",
      razon: "peticion_base",
      razon_texto: "Vigilar el colgajo",
    });
    expect(datosCierre({ ...e, sale: "alta", razon: "se_agravo" })).toMatchObject({
      sale: "alta",
      razon: null,
      razon_texto: null,
    });
    expect(datosCierre(normal())).not.toHaveProperty("sale");
  });

  it("cirugía ya cerrada sin salida: lo que falta y el motivo, con los textos del cierre (0964)", () => {
    const x = { sale: null, razon: null, razonTexto: "" };
    expect(faltaSale(x)).toBe("cómo sale");
    expect(faltaSale({ ...x, sale: "alta" })).toBeNull();
    expect(faltaSale({ ...x, sale: "en_evolucion" })).toBe("por qué sigue en evolución");
    expect(faltaSale({ ...x, sale: "en_evolucion", razon: "peticion_base" })).toBe(
      "por qué sigue en evolución",
    );
    expect(motivoDeSalida({ ...x, sale: "prealta", razon: "se_agravo" })).toBeNull();
    const ev = { ...x, sale: "en_evolucion" as const };
    expect(motivoDeSalida({ ...ev, razon: "complicacion" })).toBe("Complicación posquirúrgica");
    expect(motivoDeSalida({ ...ev, razon: "complicacion" }, " Sangrado ")).toBe(
      "Complicación posquirúrgica: Sangrado",
    );
    expect(motivoDeSalida({ ...ev, razon: "se_agravo" })).toBe("Se agravó");
    expect(motivoDeSalida({ ...ev, razon: "otro_servicio" })).toBe("A cargo de otro servicio");
    expect(motivoDeSalida({ ...ev, razon: "traslado" })).toBe("Espera de traslado a otra unidad");
    expect(motivoDeSalida({ ...ev, razon: "peticion_base", razonTexto: " Vigilar " })).toBe(
      "Por petición del médico de base: Vigilar",
    );
  });

  it("arma lo que recibe la base", () => {
    const e = normal();
    expect(todoLoPedido(e)).toBe(true);
    expect(datosCierre(e)).toEqual({
      fue_la_planeada: true,
      procedimiento_cie9: null,
      procedimiento_texto: null,
      complicaciones: false,
      complicaciones_texto: null,
      sangrado_ml: 200,
      entrada: "2026-12-11T14:00:00.000Z",
      salida: "2026-12-11T16:00:00.000Z",
      cirujano_id: "c1",
      mayor: true,
      herida: "contaminada",
      material: [{ clave: null, descripcion: "DHS", cantidad: 1, de_solicitud: true }],
    });
  });
});

describe("«Falta:» con el nombre de cada pregunta (18-dic)", () => {
  it("nombra la pregunta tal como se lee en la pantalla", () => {
    const e = normal();
    expect(textoFalta({ ...e, planeada: null, herida: null })).toBe(
      "Falta: ¿Se hizo la cirugía planeada?\u00a0· Tipo de herida",
    );
    expect(textoFalta({ ...e, planeada: false })).toBe("Falta: ¿Cuál se hizo?");
    expect(
      textoFalta({ ...e, planeada: false, realizadaCie9: { codigo: "79.35", texto: "" } }),
    ).toBe("Falta: ¿Cuál se hizo? (complemento)");
    expect(
      textoFalta({
        ...e,
        complicaciones: null,
        sangrado: null,
        salida: e.entrada,
        material: e.material.map((m) => ({ ...m, usado: false })),
        internado: true,
      }),
    ).toBe(
      "Falta: Complicaciones\u00a0· Sangrado\u00a0· Entrada y salida de quirófano\u00a0· Material usado\u00a0· ¿Cómo sale?",
    );
    expect(textoFalta({ ...e, internado: true, sale: "en_evolucion" })).toBe(
      "Falta: ¿Por qué sigue en evolución?",
    );
    expect(textoFalta(base())).toBe("Falta: ¿Se operó?");
    const no = { ...base(), realizada: false };
    expect(textoFalta(no)).toBe("Falta: ¿Qué pasó?");
    expect(textoFalta({ ...no, tipo: "suspendida" })).toBe("Falta: Causa");
    expect(textoFalta({ ...no, tipo: "suspendida", grupo: "recursos" })).toBe("Falta: Motivo");
    expect(textoFalta({ ...no, tipo: "cancelada" })).toBe("Falta: Motivo");
  });

  it("código y texto juntos; sin uno de los dos, el otro solo", () => {
    expect(conCodigo("79.32", "RAFI de radio distal derecho")).toBe(
      "79.32 · RAFI de radio distal derecho",
    );
    expect(conCodigo("", "Osteosíntesis")).toBe("Osteosíntesis");
    expect(conCodigo("79.32", " ")).toBe("79.32");
    expect(conCodigo(null, null)).toBe("");
  });
});

describe("«Salió como se planeó»", () => {
  it("llena lo normal y deja pendientes el sangrado y el tipo de herida", () => {
    const e = conLoPlaneado(base());
    expect(e.sangrado).toBeNull();
    expect(e.herida).toBeNull();
    expect(faltan(e)).toEqual(["sangrado", "tipo de herida"]);
    expect(faltanEnCorto(e)).toEqual(["sangrado", "tipo de herida"]);
    expect(salioComoSePlaneo(e)).toBe(true);
    expect(todoLoPedido(e)).toBe(true);
    expect(datosCierre({ ...e, sangrado: 100, herida: "contaminada" })).toMatchObject({
      fue_la_planeada: true,
      complicaciones: false,
      sangrado_ml: 100,
      herida: "contaminada",
      cirujano_id: "c1",
      material: [{ descripcion: "DHS", cantidad: 1 }],
    });
  });
  it("sin cirujano lo sigue pidiendo; no inventa quién operó ni cómo sale", () => {
    const e = conLoPlaneado({ ...base(), cirujanoId: null, internado: true });
    expect(e.cirujanoId).toBeNull();
    expect(faltan(e).map((k) => preguntaDe(k, e))).toEqual([
      "sangrado",
      "cirujano",
      "herida",
      "sale",
    ]);
    expect(faltan(e)).toEqual(["sangrado", "quién operó", "tipo de herida", "cómo sale"]);
  });
  it("respeta lo que ya se eligió y deja de decirlo si algo cambia", () => {
    const e = conLoPlaneado({ ...base(), sangrado: 300, herida: "limpia_contaminada" });
    expect([e.sangrado, e.herida]).toEqual([300, "limpia_contaminada"]);
    expect(salioComoSePlaneo({ ...e, complicaciones: true })).toBe(false);
    expect(
      salioComoSePlaneo({ ...e, material: e.material.map((m) => ({ ...m, cantidad: 0 })) }),
    ).toBe(false);
    expect(salioComoSePlaneo({ ...e, realizada: false })).toBe(false);
  });
});

import { ZONA_HORARIA } from "@/lib/dominio/fechas";
import {
  cirugiasSinRenglon,
  cuentaDeCirugias,
  renglonCirugiaAparte,
} from "@/lib/dominio/censo/salidas";
import { describe, expect, it } from "vitest";
import {
  DESPUES,
  OTRA,
  camaElegida,
  cuando,
  PORTADA_ENTREGA,
  parrafosEntrega,
  minusculaInicial,
  dependenciasDe,
  destinoElegido,
  egresaDeVerdad,
  egresoPorMotivo,
  egresoPrecargado,
  esMotivoSinCirugia,
  sinCirugiaDelEgreso,
  egresoSinRevision,
  faltaContestar,
  fechasProximas,
  instanteMerida,
  pasosActualizar,
  pasosAltaDemorada,
  pasosCama,
  pasosDestino,
  pasosEgreso,
  pasosEgresoConCirugia,
  pendientesDelEgreso,
  TIPOS_EGRESO_INICIAL,
  EGRESOS_PESE_AL_PRIORITARIO,
  notaPrioritarioAlEgreso,
  salePeseAlPrioritario,
  AHORA_EGRESO,
  diasDelEgreso,
  horaDelDia,
  motivoHoraEgreso,
  textoHoraEgreso,
  pasosSalida,
  pasosTercerNivel,
  planEgreso,
  planSalida,
  planTercerNivel,
  textoConfirmarEgreso,
  textoRespuesta,
  valor,
  type ContextoEgreso,
  type ContextoSalida,
  type PasoSalida,
  type Respuestas,
} from "./flujo-salidas";

const ahora = new Date("2026-11-29T19:40:00Z"); // 13:40 en Mérida
const salida: ContextoSalida = {
  sugerirHb: false,
  sangradoMl: 80,
  cirugiaMayor: false,
  prealtaEstimada: "mañana a las 14:20",
  ahora,
};
const ids = (p: { id: string }[]) => p.map((x) => x.id);

describe("salida del operado", () => {
  it("alta sin Hb sugerida: una sola pregunta (Fila → Marcar salida → Alta → Guardar = 4 toques)", () => {
    expect(ids(pasosSalida({}, salida))).toEqual(["salida"]);
    expect(planSalida({ salida: "alta" }, salida)).toEqual([{ tipo: "salida", salida: "alta" }]);
  });

  it("con Hb sugerida pregunta la Hb con «Sí» sugerido y crea el pendiente", () => {
    const c = { ...salida, sugerirHb: true, sangradoMl: 150 };
    const pasos = pasosSalida({ salida: "alta" }, c);
    expect(ids(pasos)).toEqual(["salida", "hb"]);
    expect(pasos[1].ayuda).toContain("150 ml");
    expect(pasos[1].opciones?.find((o) => o.valor === "si")?.sugerida).toBe(true);
    expect(planSalida({ salida: "alta", hb: "si" }, c)).toContainEqual({
      tipo: "pendiente",
      pendiente: "hb_posquirurgica",
    });
  });

  it("en evolución exige motivo; complicación con texto o «Después» (queda pendiente)", () => {
    const a = {
      salida: "en_evolucion",
      motivo: "Complicación posquirúrgica",
      comp: OTRA,
      comp_txt: "Seroma",
    };
    expect(ids(pasosSalida(a, salida))).toEqual(["salida", "motivo", "comp", "comp_txt"]);
    expect(planSalida(a, salida)[0]).toEqual({
      tipo: "salida",
      salida: "en_evolucion",
      motivo: "Complicación posquirúrgica: Seroma",
    });
    const despues = planSalida({ ...a, comp: DESPUES }, salida);
    expect(despues).toContainEqual({ tipo: "pendiente_libre", texto: "Registrar la complicación" });
  });

  it("«Por petición del médico de base» exige escribir la razón, y va con la frase del cierre", () => {
    const a = { salida: "en_evolucion", motivo: "Por petición del médico de base" };
    const pasos = pasosSalida(a, salida);
    expect(ids(pasos)).toEqual(["salida", "motivo", "razon"]);
    expect(pasos[2].entrada).toMatchObject({ contador: 250 });
    for (const razon of [undefined, "  "])
      expect(faltaContestar(pasos, { ...a, ...(razon ? { razon } : {}) })?.id).toBe("razon");
    expect(planSalida({ ...a, razon: " Vigilar el colgajo " }, salida)).toEqual([
      {
        tipo: "salida",
        salida: "en_evolucion",
        motivo: "Por petición del médico de base: Vigilar el colgajo",
      },
    ]);
    // Las demás razones no llevan paso de más.
    expect(ids(pasosSalida({ ...a, motivo: "Se agravó" }, salida))).not.toContain("razon");
  });

  it("se agravó → marcar grave con motivo; otro servicio y traslado encadenan sus pasos", () => {
    const g = { salida: "en_evolucion", motivo: "Se agravó", gq: "si", s_gm: "Derrame pleural" };
    expect(ids(pasosSalida(g, salida))).toEqual(["salida", "motivo", "gq", "s_gm"]);
    expect(planSalida(g, salida)).toContainEqual({ tipo: "grave", motivo: "Derrame pleural" });
    const o = { salida: "en_evolucion", motivo: "A cargo de otro servicio" };
    expect(ids(pasosSalida(o, salida))).toEqual(["salida", "motivo", "s_os", "s_om", "s_ou"]);
    const t = { salida: "en_evolucion", motivo: "Espera de traslado a otra unidad" };
    expect(ids(pasosSalida(t, salida))).toEqual([
      "salida",
      "motivo",
      "s_ud",
      "s_tf",
      "s_th",
      "s_tfo",
    ]);
  });

  it("las dependencias son transitivas (corregir la salida vuelve a pedir todo lo de abajo)", () => {
    const g = { salida: "en_evolucion", motivo: "Se agravó", gq: "si", s_gm: OTRA };
    const d = dependenciasDe(pasosSalida(g, salida));
    expect(d.salida).toEqual(expect.arrayContaining(["motivo", "gq", "s_gm", "s_gm_txt"]));
    expect(d.gq).toEqual(expect.arrayContaining(["s_gm", "s_gm_txt"]));
  });
});

const egreso: ContextoEgreso = {
  estado: "listo_para_alta",
  ambulanciaSugerida: false,
  diagnostico: "Fractura del cuello del fémur",
  pendientes: [],
};

describe("egreso", () => {
  it("listo para alta: el tipo viene precargado y solo pregunta cómo se va (4 toques desde la fila)", () => {
    const pre = egresoPrecargado("listo_para_alta");
    // La hora va precargada en «Ahora»: no se pregunta (se corrige desde el resumen).
    expect(pre).toEqual({ tipo: "alta", hora: AHORA_EGRESO });
    const pasos = pasosEgreso(pre, egreso, pre);
    expect(ids(pasos)).toEqual(["tipo", "medio", "hora"]);
    expect(pasos[1].enlacePie).toEqual({
      texto: "No es alta: cambiar tipo de egreso",
      paso: "tipo",
    });
    expect(pasos[1].opciones?.find((o) => o.valor === "propios_medios")?.sugerida).toBe(true);
    expect(egresoPrecargado("en_evolucion")).toEqual({ hora: AHORA_EGRESO });
  });

  it("egreso corto (e3): listo para alta que se va de alta guarda sin «Revisa y confirma»", () => {
    const pre = egresoPrecargado("listo_para_alta");
    expect(egresoSinRevision("listo_para_alta", pre, pre)).toBe(true);
    expect(egresoSinRevision("alta_demorada", egresoPrecargado("alta_demorada"), pre)).toBe(true);
    // Cambió el tipo (defunción, traslado, voluntaria): con revisión.
    for (const tipo of ["defuncion", "traslado", "alta_voluntaria"])
      expect(egresoSinRevision("listo_para_alta", pre, { ...pre, tipo })).toBe(false);
    // No estaba listo (en evolución, prealta): con revisión aunque elija «Alta».
    expect(
      egresoSinRevision("en_evolucion", egresoPrecargado("en_evolucion"), { tipo: "alta" }),
    ).toBe(false);
    expect(egresoSinRevision("prealta", egresoPrecargado("prealta"), pre)).toBe(false);
    // Sin resumen donde corregirla, la hora real se cambia desde «¿Cómo se va?».
    const medio = pasosEgreso(pre, egreso, pre)[1];
    expect(medio.otroEnlacePie).toEqual({ texto: "Egresó antes: cambiar la hora", paso: "hora" });
    expect(
      pasosEgreso({ ...pre, hora: "2026-12-01T10:00:00Z" }, egreso, pre)[1].otroEnlacePie,
    ).toBe(undefined);
    expect(
      pasosEgreso(
        { hora: AHORA_EGRESO, tipo: "alta" },
        { ...egreso, estado: "en_evolucion" },
        {},
      )[1].otroEnlacePie,
    ).toBe(undefined);
  });

  it("ambulancia sugerida por diagnóstico; sin ambulancia es inmediata (alta demorada, sin resumen)", () => {
    const c = { ...egreso, ambulanciaSugerida: true };
    const pasos = pasosEgreso({ tipo: "alta", medio: "ambulancia" }, c, {});
    expect(pasos[1].ayuda).toBe("Sugerido por su diagnóstico: fractura del cuello del fémur.");
    expect(pasos[1].opciones?.find((o) => o.valor === "ambulancia")?.sugerida).toBe(true);
    const amb = pasos.find((p) => p.id === "amb")!;
    expect(amb.opciones?.filter((o) => o.inmediata).map((o) => o.valor)).toEqual([
      "no_solicitada",
      "solicitada",
    ]);
    const plan = planEgreso({ tipo: "alta", medio: "ambulancia", amb: "solicitada" }, c);
    expect(egresaDeVerdad(plan)).toBe(false);
    expect(egresaDeVerdad(planEgreso({ tipo: "alta", medio: "propios_medios" }, c))).toBe(true);
  });

  it("defunción: no pregunta el medio y el botón es sobrio", () => {
    expect(ids(pasosEgreso({ tipo: "defuncion" }, egreso, {}))).toEqual(["tipo", "hora"]);
    expect(textoConfirmarEgreso({ tipo: "defuncion" })).toBe("Registrar defunción");
    expect(planEgreso({ tipo: "defuncion", medio: "ambulancia" }, egreso).medio).toBeUndefined();
  });

  it("pendientes abiertos: un toque, o uno por uno con su decisión", () => {
    const c = {
      ...egreso,
      pendientes: [
        { id: "p1", texto: "Rx de control" },
        { id: "p2", texto: "Curación" },
      ],
    };
    const a = {
      tipo: "alta",
      medio: "propios_medios",
      pend: "uno_por_uno",
      pi_p1: "hecho",
      pi_p2: "no_aplica",
    };
    expect(ids(pasosEgreso(a, c, {}))).toEqual(["tipo", "medio", "hora", "pend", "pi_p1", "pi_p2"]);
    expect(planEgreso(a, c)).toEqual({
      tipo: "alta",
      medio: "propios_medios",
      ambulancia: undefined,
      pendientes: "uno_por_uno",
      decisiones: [
        { pendienteId: "p1", decision: "hecho" },
        { pendienteId: "p2", decision: "no_aplica" },
      ],
    });
    expect(planEgreso({ ...a, pend: "resueltos" }, c).decisiones).toBeUndefined();
  });

  describe("hora real del egreso", () => {
    // 13:40 en Mérida; ingresó a las 10:00 de hoy (hace 3 h 40 min).
    const c: ContextoEgreso = { ...egreso, ahora, ingresoEn: "2026-11-29T16:00:00Z" };
    const base = { tipo: "alta", medio: "propios_medios" };

    it("«Ahora» por omisión: no manda hora (la pone el servidor)", () => {
      expect(planEgreso({ ...base, hora: AHORA_EGRESO }, c).egresoEn).toBeUndefined();
      const hora = pasosEgreso({ ...base, hora: AHORA_EGRESO }, c, {}).find(
        (p) => p.id === "hora",
      )!;
      expect(textoRespuesta(hora, { hora: AHORA_EGRESO })).toBe("Ahora · 13:40");
    });

    it("hace 30 min, 1 h o 2 h; ninguna antes del ingreso", () => {
      const hora = pasosEgreso(base, c, {}).find((p) => p.id === "hora")!;
      expect(hora.opciones?.map((o) => o.titulo)).toEqual([
        "Ahora",
        "Hace 30 min",
        "Hace 1 h",
        "Hace 2 h",
        "Otra hora",
      ]);
      const tarde = { ...c, ingresoEn: "2026-11-29T19:00:00Z" }; // ingresó hace 40 min
      expect(
        pasosEgreso(base, tarde, {})
          .find((p) => p.id === "hora")!
          .opciones?.map((o) => o.titulo),
      ).toEqual(["Ahora", "Hace 30 min", "Otra hora"]);
      const hace1h = hora.opciones!.find((o) => o.titulo === "Hace 1 h")!.valor;
      expect(planEgreso({ ...base, hora: hace1h }, c).egresoEn).toBe("2026-11-29T18:40:00.000Z");
      expect(textoRespuesta(hora, { hora: hace1h })).toBe("hoy 12:40");
    });

    it("otra hora, ingresó hoy: no pregunta el día; nunca futura ni antes del ingreso", () => {
      const a = { ...base, hora: OTRA, hora_txt: "11:30" };
      expect(ids(pasosEgreso(a, c, {}))).toEqual(["tipo", "medio", "hora", "hora_txt"]);
      const hora = pasosEgreso(a, c, {}).find((p) => p.id === "hora")!;
      expect(hora.opciones?.at(-1)?.titulo).toBe("Otra hora");
      expect(planEgreso(a, c).egresoEn).toBe("2026-11-29T17:30:00.000Z");
      expect(textoRespuesta(hora, a)).toBe("hoy 11:30");
      const txt = pasosEgreso(a, c, {}).find((p) => p.id === "hora_txt")!;
      expect(txt.ayuda).toContain("hasta las 13:40");
      expect(txt.ayuda).toContain("ingresó a las 10:00");
      expect(txt.entrada?.validar?.("11:30", a)).toBeNull();
      expect(txt.entrada?.validar?.("13:41", a)).toMatch(/futura/);
      expect(txt.entrada?.validar?.("09:59", a)).toMatch(/anterior al ingreso/);
      expect(txt.entrada?.validar?.("25:00", a)).not.toBeNull();
    });

    it("otra hora: hoy, ayer o antier con un toque y después la hora (hasta 72 h)", () => {
      // Ingresó hace 4 días: se ofrecen los tres.
      const viejo = { ...c, ingresoEn: "2026-11-25T16:00:00Z" };
      const hora = pasosEgreso(base, viejo, {}).find((p) => p.id === "hora")!;
      expect(hora.opciones?.at(-1)?.titulo).toBe("Otra hora · hoy, ayer o antier");
      const a = { ...base, hora: OTRA };
      expect(ids(pasosEgreso(a, viejo, {}))).toEqual([
        "tipo",
        "medio",
        "hora",
        "hora_dia",
        "hora_txt",
      ]);
      const dia = pasosEgreso(a, viejo, {}).find((p) => p.id === "hora_dia")!;
      expect(dia.opciones?.map((o) => [o.titulo, o.valor])).toEqual([
        ["Hoy", "2026-11-29"],
        ["Ayer", "2026-11-28"],
        ["Antier", "2026-11-27"],
      ]);
      // El día no tiene renglón propio en el resumen: lo dice el de la hora.
      expect(dia.sinResumen).toBe(true);
      const antier = { ...a, hora_dia: "2026-11-27", hora_txt: "23:50" };
      expect(planEgreso(antier, viejo).egresoEn).toBe("2026-11-28T05:50:00.000Z");
      expect(textoRespuesta(hora, antier)).toBe("antier 23:50");
      expect(textoRespuesta(hora, { ...antier, hora_dia: "2026-11-28" })).toBe("ayer 23:50");
      const txt = pasosEgreso(antier, viejo, {}).find((p) => p.id === "hora_txt")!;
      expect(txt.depende).toBe("hora_dia");
      expect(txt.entrada?.validar?.("00:00", antier)).toBeNull();
      // Hoy después de ahora: futura.
      expect(txt.entrada?.validar?.("13:41", { ...antier, hora_dia: "2026-11-29" })).toMatch(
        /futura/,
      );
    });

    it("otra hora: los días que terminaron antes del ingreso no se ofrecen", () => {
      // Ingresó ayer a las 20:00: hoy y ayer; ayer a las 19:00 es antes del ingreso.
      const ayer = { ...c, ingresoEn: "2026-11-29T02:00:00Z" };
      expect(diasDelEgreso(ahora, ayer.ingresoEn).map((d) => d.titulo)).toEqual(["Hoy", "Ayer"]);
      const a = { ...base, hora: OTRA, hora_dia: "2026-11-28" };
      const txt = pasosEgreso(a, ayer, {}).find((p) => p.id === "hora_txt")!;
      expect(txt.entrada?.validar?.("19:00", a)).toMatch(/anterior al ingreso/);
      expect(txt.entrada?.validar?.("21:15", a)).toBeNull();
      expect(diasDelEgreso(ahora).map((d) => d.titulo)).toEqual(["Hoy", "Ayer", "Antier"]);
    });

    it("la hora de un día: pared de Mérida; más de 72 h atrás no sirve", () => {
      expect(horaDelDia("2026-11-28", "23:50")?.toISOString()).toBe("2026-11-29T05:50:00.000Z");
      expect(horaDelDia("2026-11-28", "25:00")).toBeNull();
      expect(textoHoraEgreso("2026-11-29T05:50:00.000Z", ahora)).toBe("ayer 23:50");
      expect(textoHoraEgreso("2026-11-26T05:50:00.000Z", ahora)).toBe("25/11 23:50");
      expect(motivoHoraEgreso(new Date("2026-11-26T19:39:00Z"), ahora)).toMatch(/72 horas/);
      expect(motivoHoraEgreso(new Date("2026-11-26T19:41:00Z"), ahora)).toBeNull();
    });

    it("defunción: «¿A qué hora fue la defunción?»", () => {
      const hora = pasosEgreso({ tipo: "defuncion" }, c, {}).find((p) => p.id === "hora")!;
      expect(hora.pregunta).toBe("¿A qué hora fue la defunción?");
    });
  });
});

describe("un toque: alta demorada, actualizar, cama", () => {
  it("alta demorada: causa de un toque u «Otra causa» escrita", () => {
    expect(ids(pasosAltaDemorada({}))).toEqual(["causa"]);
    const a = { causa: OTRA, causa_txt: "Sin cama en su unidad" };
    expect(ids(pasosAltaDemorada(a))).toEqual(["causa", "causa_txt"]);
    expect(valor(a, "causa")).toBe("Sin cama en su unidad");
  });

  it("actualizar: a cargo de otro servicio ofrece «Regresa a Ortopedia»; si no, «Ya puede irse»", () => {
    const otro = pasosActualizar("A cargo de Medicina Interna: sepsis", null)[0];
    expect(otro.pregunta).toBe("¿En qué va hoy?");
    expect(otro.opciones?.map((o) => o.valor)).toContain("regresa_ortopedia");
    const propio = pasosActualizar(null, "Complicación posquirúrgica")[0];
    expect(propio.opciones?.map((o) => o.valor)).toContain("puede_irse");
    expect(propio.opciones?.every((o) => o.inmediata)).toBe(true);
  });

  it("actualizar: si una revaloración espera a que mejore, primero «Ya está en condiciones»", () => {
    const [u] = pasosActualizar(null, null, {}, true, "en_evolucion", "Se reabre la valoración");
    expect(u.opciones?.[0]).toMatchObject({
      valor: "en_condiciones",
      titulo: "Ya está en condiciones de revalorar",
      inmediata: true,
    });
    // «Todavía no» es «Sigue igual», como cualquier día.
    expect(u.opciones?.map((o) => o.valor)).toContain("sigue_igual");
    const [sin] = pasosActualizar(null, null);
    expect(sin.opciones?.map((o) => o.valor)).not.toContain("en_condiciones");
  });

  it("actualizar: «Ya puede irse» con pendientes vivos avisa y los muestra (Ángel, 4 dic)", () => {
    const vivos = ["Curación", "Rx de control"];
    const [u] = pasosActualizar(null, null, {}, false, "en_evolucion", null, vivos);
    const irse = u.opciones?.find((o) => o.valor === "puede_irse");
    expect(irse?.inmediata).toBe(false);
    expect(irse?.descripcion).toBe("Este paciente todavía tiene pendientes");
    const pasos = pasosActualizar(
      null,
      null,
      { u: "puede_irse" },
      false,
      "en_evolucion",
      null,
      vivos,
    );
    expect(ids(pasos)).toEqual(["u", "pendientes_vivos"]);
    expect(pasos[1].pregunta).toBe("Este paciente todavía tiene pendientes");
    expect(pasos[1].ayuda).toContain("Curación · Rx de control");
    expect(pasos[1].opciones?.map((o) => [o.valor, o.inmediata])).toEqual([
      ["ver_pendientes", true],
    ]);
    // Sin pendientes vivos, como antes: un toque. Con el protocolo, manda el candado (0421).
    expect(pasosActualizar(null, null)[0].opciones?.every((o) => o.inmediata)).toBe(true);
    expect(
      ids(pasosActualizar(null, null, { u: "puede_irse" }, true, "en_evolucion", null, vivos)),
    ).toEqual(["u", "sin_cirugia"]);
  });

  it("cama: libres del catálogo inmediatas, «En espera» y otra escrita", () => {
    const pasos = pasosCama({}, ["251", "252"], "250");
    expect(pasos[0].opciones?.map((o) => o.valor)).toEqual(["251", "252", OTRA, "__espera"]);
    expect(camaElegida({ c: "__espera" })).toBeNull();
    expect(camaElegida({ c: OTRA, c_txt: "mi-214" })).toBe("MI-214");
    expect(camaElegida({ c: "252" })).toBe("252");
  });
});

describe("traslado a otra unidad y apoyo", () => {
  it("fechas de un toque desde hoy en Mérida y la hora en su zona", () => {
    const f = fechasProximas(ahora);
    expect(f[0].valor).toBe("2026-11-29");
    expect(f[0].titulo.startsWith("Hoy · ")).toBe(true);
    expect(f[1].titulo.startsWith("Mañana · ")).toBe(true);
    expect(instanteMerida("2026-11-30", "08:00")).toBe("2026-11-30T14:00:00.000Z");
  });

  it("folio «Después» deja el pendiente de capturarlo", () => {
    const ops = planTercerNivel({ tf: "2026-11-30", th: "08:00", tfo: DESPUES });
    expect(ops[0]).toEqual({
      tipo: "tercer_nivel",
      fecha: "2026-11-30T14:00:00.000Z",
      folio: undefined,
    });
    expect(ops[1]).toEqual({ tipo: "pendiente_libre", texto: "Capturar folio del traslado" });
    expect(planTercerNivel({ tf: "2026-11-30", th: "08:00", tfo: "3n-1" })).toHaveLength(1);
  });

  it("unidad de destino: la lista del jefe más «Otra»; sin lista se escribe; «Sin anotar» no bloquea", () => {
    const unidades = ["UMAE Prueba Uno", "Hospital Prueba Dos"];
    const [ud] = pasosDestino({}, unidades);
    expect(ud.opciones?.map((o) => o.titulo)).toEqual([...unidades, "Otra unidad"]);
    expect(ids(pasosDestino({ ud: OTRA }, unidades))).toEqual(["ud", "ud_txt"]);
    expect(destinoElegido({ ud: OTRA, ud_txt: " Hospital Prueba Tres " })).toBe(
      "Hospital Prueba Tres",
    );
    expect(destinoElegido({ ud: DESPUES })).toBeUndefined();
    expect(textoRespuesta(ud, { ud: DESPUES })).toBe("Sin anotar");
    expect(pasosDestino({}, [])[0].entrada?.tipo).toBe("texto");
    expect(
      planTercerNivel({ ud: "UMAE Prueba Uno", tf: "2026-11-30", th: "08:00", tfo: "F-1" })[0],
    ).toMatchObject({ tipo: "tercer_nivel", destino: "UMAE Prueba Uno" });
  });

  it("traslado: pregunta la unidad antes de cómo se va y la manda en el plan", () => {
    const c = { ...egreso, unidadesDestino: ["UMAE Prueba Uno"] };
    expect(ids(pasosEgreso({ tipo: "traslado" }, c, {}))).toEqual(["tipo", "ud", "medio", "hora"]);
    expect(ids(pasosEgreso({ tipo: "alta" }, c, {}))).toEqual(["tipo", "medio", "hora"]);
    expect(
      planEgreso(
        { tipo: "traslado", ud: "UMAE Prueba Uno", medio: "ambulancia", amb: "disponible" },
        c,
      ).destino,
    ).toBe("UMAE Prueba Uno");
    expect(
      planEgreso({ tipo: "alta", ud: "X", medio: "propios_medios" }, c).destino,
    ).toBeUndefined();
    expect(dependenciasDe(pasosEgreso({ tipo: "traslado", ud: OTRA }, c, {})).tipo).toEqual(
      expect.arrayContaining(["ud", "ud_txt", "medio"]),
    );
  });

  it("falta contestar y el texto de las respuestas", () => {
    const pasos = pasosAltaDemorada({ causa: OTRA });
    expect(faltaContestar(pasos, { causa: OTRA })?.id).toBe("causa_txt");
    expect(faltaContestar(pasos, { causa: OTRA, causa_txt: "x" })).toBeNull();
    expect(textoRespuesta(pasos[0], { causa: OTRA, causa_txt: "Otra cosa" })).toBe("Otra cosa");
    expect(textoRespuesta(pasos[0], { causa: "Papeleo" })).toBe("Papeleo");
  });

  it("cuándo: hoy, mañana o la fecha", () => {
    expect(cuando("2026-11-29T22:00:00Z", ahora)).toBe("hoy a las 16:00");
    expect(cuando("2026-11-30T20:20:00Z", ahora)).toBe("mañana a las 14:20");
    expect(cuando("2026-12-02T14:00:00Z", ahora)).toMatch(/^el 2 dic\.? a las 08:00$/);
  });
});

describe("clave CIE-10 dentro de una frase (D2)", () => {
  it("respeta las mayúsculas de la clave; lo demás va en minúscula", () => {
    expect(minusculaInicial("S52.5 - Fractura de radio")).toBe("S52.5 - Fractura de radio");
    expect(minusculaInicial("Fractura de radio")).toBe("fractura de radio");
    expect(minusculaInicial("VPO pendiente")).toBe("VPO pendiente");
  });

  it("entrega («Ingresó por urgencias… con S52.5») y egreso («Sugerido por su diagnóstico»)", () => {
    const fila = {
      paciente: { sexo: "M", edad: 40 },
      via_ingreso: "urgencias",
      ingreso_en: "2026-12-02T13:09:00Z",
      diagnostico: {
        cie10: "S52.5",
        descripcion: null,
        texto: "Fractura de radio distal",
        lado: null,
      },
      pendientes: [],
      labs: {},
      estudios_imagen: [],
      valoraciones: {},
    } as unknown as Parameters<typeof parrafosEntrega>[0];
    expect(parrafosEntrega(fila, "ingresos")[1]).toMatch(
      / con S52\.5 - Fractura de radio distal\.$/,
    );
    const pasos = pasosEgreso(
      { tipo: "alta" },
      { ...egreso, ambulanciaSugerida: true, diagnostico: "S32.0 - Fractura lumbar" },
      {},
    );
    expect(pasos[1].ayuda).toBe("Sugerido por su diagnóstico: S32.0 - Fractura lumbar.");
  });

  it("ya egresó (0969): la prealta de la guardia lo dice y no promete cuándo se va", () => {
    const fila = {
      paciente: { sexo: "F", edad: 70 },
      diagnostico: { cie10: "S72.0", descripcion: null, texto: "Fractura de cadera", lado: null },
      prealta_hasta: "2026-12-03T13:00:00Z",
      egreso: { egreso_en: "2026-12-02T16:30:00Z", egreso_tipo: "alta" },
      pendientes: [],
      labs: {},
      estudios_imagen: [],
      valoraciones: {},
    } as unknown as Parameters<typeof parrafosEntrega>[0];
    const p = parrafosEntrega(fila, "prealtas");
    expect(p[1]).toMatch(/^Ya egresó \(alta\) .*10:30\.$/);
    expect(p.join(" ")).toContain("Estuvo en prealta en la guardia.");
    expect(p.join(" ")).not.toContain("probablemente se va");
    const pos = parrafosEntrega(fila, "posoperados");
    expect(pos.join(" ")).not.toContain("Falta marcar su salida");
  });
});

describe("todo lo que se operó en la guardia (Ángel, 26 dic; 1403)", () => {
  type Fila = Parameters<typeof parrafosEntrega>[0];
  const cirugia = (cambios: object) => ({
    cirugia_id: "c1",
    procedimiento: "Lavado de tibia",
    procedimiento_cie9: null,
    fue_la_planeada: true,
    sangrado_ml: 50,
    paciente_estable: null,
    cirujano: "Dra. Prueba Uno",
    entrada_quirofano: "2026-12-25T20:20:00Z",
    salida_quirofano: "2026-12-25T21:20:00Z",
    sala: "Sala 3",
    complicaciones: false,
    complicaciones_texto: null,
    sin_cerrar: false,
    ...cambios,
  });
  const fila = (cirugias: object[], mas: object = {}) =>
    ({
      paciente: { sexo: "F", edad: 61 },
      diagnostico: { cie10: "S82.2", descripcion: null, texto: "Fractura de tibia", lado: null },
      cirugia: { sangrado_ml: 999, procedimiento: "La última del censo", salida: null },
      cirugias_guardia: cirugias,
      pendientes: [],
      ...mas,
    }) as unknown as Fila;
  // 06:30 del 26 en el primer hospital; en Tijuana, dos horas menos.
  const reloj = { ahora: new Date("2026-12-26T12:30:00Z"), zona: ZONA_HORARIA };

  it("dos del mismo paciente: las dos, en orden, cada una con su hora, sala, cirujano y sangrado", () => {
    const f = fila([
      cirugia({}),
      cirugia({
        cirugia_id: "c2",
        procedimiento: "Fijación de tibia",
        cirujano: "Dr. Prueba Dos",
        entrada_quirofano: "2026-12-26T08:00:00Z",
        sala: null,
        sangrado_ml: null,
        complicaciones: true,
        complicaciones_texto: "Sangrado del trayecto.",
      }),
    ]);
    const dichas = [
      "Se operó ayer a las 14:20 en Sala 3: lavado de tibia (Dra. Prueba Uno).",
      "Sin complicaciones; sangró 50 ml.",
      "Se operó hoy a las 02:00: fijación de tibia (Dr. Prueba Dos).",
      "Con complicaciones: sangrado del trayecto.",
      "Falta marcar su salida.",
    ];
    expect(parrafosEntrega(f, "posoperados", reloj).slice(1)).toEqual(dichas);
    // Con la hora de su hospital.
    expect(
      parrafosEntrega(f, "posoperados", { ...reloj, zona: "America/Tijuana" }).join(" "),
    ).toContain("Se operó hoy a las 00:00: fijación");
  });

  it("un grave con dos que salieron igual: no se pierde ninguna", () => {
    const f = fila([cirugia({}), cirugia({ entrada_quirofano: "2026-12-26T08:00:00Z" })], {
      tambien: ["posoperados"],
    });
    const p = parrafosEntrega(f, "graves", reloj);
    expect(p.filter((t) => t.startsWith("Se operó"))).toHaveLength(2);
    expect(p.filter((t) => t === "Sin complicaciones; sangró 50 ml.")).toHaveLength(2);
  });

  it("la urgencia sin cerrar no dice cómo salió", () => {
    const p = parrafosEntrega(
      fila([cirugia({ sin_cerrar: true, sangrado_ml: null })]),
      "por_operar",
      reloj,
    );
    expect(p.slice(1, 3)).toEqual([
      "Entró a quirófano ayer a las 14:20 en Sala 3: lavado de tibia (Dra. Prueba Uno).",
      "Falta registrar cómo terminó.",
    ]);
    expect(p.join(" ")).not.toMatch(/operó|marcar su salida/);
  });

  it("la cuenta dice lo mismo que «Cómo va la guardia»: realizadas y por operar", () => {
    expect(cuentaDeCirugias({ realizadas: 5, por_operar: 1 })).toBe("5 realizadas · 1 por operar");
    expect(cuentaDeCirugias({ realizadas: 1, por_operar: 0 })).toBe("1 realizada");
    expect(cuentaDeCirugias({ realizadas: 0, por_operar: 0 })).toBe("Ninguna");
  });

  it("dice por qué la cuenta es mayor que los renglones, y solo lo que haya", () => {
    const linea = (realizadas: number, por_operar: number) =>
      cirugiasSinRenglon({
        cirugias: { total: realizadas + por_operar, realizadas, por_operar },
        // Con renglón: una realizada (en dos secciones) y una abierta. La de otra guardia no cuenta.
        secciones: ["graves", "posoperados"].map((clave) => ({
          clave,
          titulo: "",
          pacientes: [fila([cirugia({})])],
        })),
        cirugias_aparte: [
          { ...cirugia({ cirugia_id: "c2", sin_cerrar: true }), guardia: null },
          { ...cirugia({ cirugia_id: "c3" }), guardia: { dia: "2026-12-24", nombre: "B" } },
        ],
      } as unknown as Parameters<typeof cirugiasSinRenglon>[0]);
    expect(linea(1, 1)).toBeNull();
    expect(linea(2, 2)).toBe("2 sin renglón: 1 programada que no ha entrado y 1 sin hora");
    expect(linea(1, 3)).toBe("2 sin renglón: 2 programadas que no han entrado");
    expect(linea(3, 1)).toBe("2 sin renglón: 2 sin hora");
  });

  it("la que se corrigió después de entregarse lo dice, en su renglón y en la tarjeta", () => {
    const c = cirugia({ corregida: true, sangrado_ml: 400 });
    expect(
      renglonCirugiaAparte({ ...c, nombre: "Ficticio", cama: null, guardia: null }, reloj).detalle,
    ).toMatch(/^Corregida después de entregarse · Ayer .*sangró 400 ml$/);
    expect(parrafosEntrega(fila([c]), "posoperados", reloj)).toContain(
      "Corregida después de entregarse.",
    );
  });

  it("la que no va en una tarjeta: su renglón, con la hora de su hospital", () => {
    const c = { ...cirugia({}), nombre: "Ficticio", cama: null, guardia: null };
    expect(renglonCirugiaAparte(c, reloj)).toEqual({
      procedimiento: "Lavado de tibia",
      detalle: "Ayer a las 14:20 en Sala 3 · Dra. Prueba Uno · Sin complicaciones; sangró 50 ml",
    });
    expect(
      renglonCirugiaAparte({ ...c, entrada_quirofano: "2026-12-24T12:30:00Z" }, reloj).detalle,
    ).toMatch(/^El 24 dic a las 06:30 en Sala 3/);
  });
});

describe("«Tiene: Rx» y «Le falta: radiografía de la lesión» (D13)", () => {
  const fila = (pendientes: { tipo: string }[]) =>
    ({
      paciente: { sexo: "F", edad: 61 },
      via_ingreso: "urgencias",
      ingreso_en: "2026-12-02T13:09:00Z",
      diagnostico: {
        cie10: "S52.5",
        descripcion: null,
        texto: "Fractura de radio distal",
        lado: null,
      },
      pendientes,
      labs: {},
      estudios_imagen: ["radiografia", "tac"],
      valoraciones: {},
    }) as unknown as Parameters<typeof parrafosEntrega>[0];

  it("con su renglón abierto, la Rx del ingreso no se dice dos veces", () => {
    const p = parrafosEntrega(fila([{ tipo: "rx_lesion" }, { tipo: "ecg" }]), "ingresos");
    expect(p).toContain("Tiene: TAC.");
    expect(p).toContain("Le falta: marcar la radiografía de la lesión (la trae del ingreso), ECG.");
  });

  it("ya marcada: «Tiene: Rx» y no falta", () => {
    const p = parrafosEntrega(fila([{ tipo: "ecg" }]), "ingresos");
    expect(p).toContain("Tiene: Rx, TAC.");
    expect(p).toContain("Le falta: ECG.");
  });
});

describe("entrega: laboratorios de la guardia", () => {
  it("portada propia y la tarjeta lee los laboratorios capturados a mano", () => {
    expect(PORTADA_ENTREGA.laboratorios.titulo).toBe("Laboratorios de la guardia");
    const fila = {
      paciente: { sexo: "F", edad: 61 },
      diagnostico: { descripcion: "Fractura de cadera", texto: null, lado: "derecho" },
      pendientes: [],
      laboratorios_guardia: [
        { nombre: "NT-proBNP", valor: "1450", unidad: "pg/mL" },
        { nombre: "Anticuerpos antinucleares", valor: "1:160", unidad: null },
      ],
    } as unknown as Parameters<typeof parrafosEntrega>[0];
    expect(parrafosEntrega(fila, "laboratorios")).toEqual([
      "Femenino de 61 años.",
      "Fractura de cadera derecho.",
      "Laboratorios: NT-proBNP 1450 pg/mL; Anticuerpos antinucleares 1:160.",
    ]);
  });
});

describe("candado de alta: ¿por qué se va sin operarse? (0421)", () => {
  it("alta demorada con el protocolo abierto: primero el motivo; voluntaria y traslado siguen al egreso", () => {
    expect(ids(pasosAltaDemorada({}, true))).toEqual(["sin_cirugia", "causa"]);
    expect(ids(pasosAltaDemorada({ sin_cirugia: "manejo_conservador" }, true))).toEqual([
      "sin_cirugia",
      "causa",
    ]);
    expect(ids(pasosAltaDemorada({ sin_cirugia: "alta_voluntaria" }, true))).toEqual([
      "sin_cirugia",
    ]);
    const paso = pasosAltaDemorada({}, true)[0];
    expect(paso.opciones?.map((o) => [o.valor, !!o.inmediata])).toEqual([
      ["manejo_conservador", false],
      ["alta_voluntaria", true],
      ["traslado", true],
    ]);
    expect(egresoPorMotivo("traslado")).toBe("traslado");
    expect(egresoPorMotivo("manejo_conservador")).toBeNull();
    expect(esMotivoSinCirugia("porque si")).toBe(false);
  });

  it("«Ya puede irse» con el protocolo abierto ya no guarda en un toque: pregunta el motivo", () => {
    const u = pasosActualizar(null, "Manejo médico", {}, true)[0];
    expect(u.opciones?.find((o) => o.valor === "puede_irse")?.inmediata).toBe(false);
    expect(u.opciones?.find((o) => o.valor === "sigue_igual")?.inmediata).toBe(true);
    expect(ids(pasosActualizar(null, "Manejo médico", { u: "puede_irse" }, true))).toEqual([
      "u",
      "sin_cirugia",
    ]);
    expect(ids(pasosActualizar(null, "Manejo médico", { u: "puede_irse" }, false))).toEqual(["u"]);
  });

  it("egreso de alta con el protocolo abierto pide el motivo; voluntaria y traslado lo cierran solos", () => {
    const c: ContextoEgreso = {
      ...egreso,
      protocoloPendiente: true,
      pendientes: [
        { id: "p1", texto: "Electrocardiograma", protocolo: true },
        { id: "p2", texto: "Curación", protocolo: false },
      ],
    };
    const alta = { tipo: "alta", medio: "propios_medios", hora: AHORA_EGRESO };
    expect(ids(pasosEgreso(alta, c, {}))).toContain("sin_cirugia");
    expect(sinCirugiaDelEgreso(alta, c)).toBeNull();
    const conservador = { ...alta, sin_cirugia: "manejo_conservador" };
    expect(sinCirugiaDelEgreso(conservador, c)).toBe("manejo_conservador");
    // Los del protocolo ya no se preguntan: se cierran con el motivo.
    expect(pasosEgreso(conservador, c, {}).find((p) => p.id === "pend")?.pregunta).toBe(
      "Tiene 1 pendiente abierto",
    );
    const voluntaria = { tipo: "alta_voluntaria", medio: "propios_medios", hora: AHORA_EGRESO };
    expect(ids(pasosEgreso(voluntaria, c, {}))).not.toContain("sin_cirugia");
    expect(planEgreso(voluntaria, c).sinCirugia).toBe("alta_voluntaria");
    expect(planEgreso({ ...voluntaria, pend: "no_aplican" }, c).pendientes).toBe("no_aplican");
    // Sin protocolo pendiente, nada cambia.
    expect(planEgreso(voluntaria, egreso).sinCirugia).toBeUndefined();
  });

  it("«Alta voluntaria» del menú «Más»: el egreso con ese tipo ya elegido", () => {
    const pre = egresoPrecargado("en_evolucion", "alta_voluntaria");
    expect(pre).toEqual({ tipo: "alta_voluntaria", hora: AHORA_EGRESO });
    const pasos = pasosEgreso(pre, egreso, pre);
    expect(pasos.find((p) => p.id === "medio")?.enlacePie?.texto).toBe("Cambiar tipo de egreso");
  });
});

describe("actualizar hoy a quien ya puede irse (0422)", () => {
  it("listo para alta o alta demorada: sin «Ya puede irse», con «Empeoró» que lo regresa", () => {
    const u = pasosActualizar(null, null, {}, false, "alta_demorada")[0];
    expect(u.opciones?.map((o) => o.valor)).toEqual(["sigue_igual", "mejoro", "empeoro"]);
    expect(u.opciones?.find((o) => o.valor === "empeoro")?.descripcion).toBe(
      "Regresa a «en evolución»",
    );
    expect(u.ayuda).toContain("Alta demorada");
  });
});

describe("prioritarios del jefe al egreso (0593; Ángel, 5 dic)", () => {
  const c: ContextoEgreso = {
    estado: "en_evolucion",
    ambulanciaSugerida: false,
    diagnostico: "Fractura",
    pendientes: [
      { id: "p1", texto: "Llamar a trabajo social", prioritario: true },
      { id: "p2", texto: "Curación" },
    ],
  };
  it("defunción, alta voluntaria y traslado no preguntan el prioritario (la base lo cierra sola)", () => {
    expect(ids([...pendientesDelEgreso({ tipo: "defuncion" }, c)])).toEqual(["p2"]);
    expect(ids([...pendientesDelEgreso({ tipo: "alta_voluntaria" }, c)])).toEqual(["p2"]);
    expect(ids([...pendientesDelEgreso({ tipo: "traslado" }, c)])).toEqual(["p2"]);
    expect(ids([...pendientesDelEgreso({ tipo: "alta" }, c)])).toEqual(["p1", "p2"]);
    const plan = planEgreso({ tipo: "defuncion", hora: AHORA_EGRESO, pend: "no_aplican" }, c);
    expect(plan.pendientes).toBe("no_aplican");
  });
  it("con un prioritario solo se ofrecen defunción, traslado y alta voluntaria (Ángel, 6 dic)", () => {
    const tipo = pasosEgreso({}, c, {}).find((p) => p.id === "tipo");
    expect(tipo?.opciones?.map((o) => o.valor)).toEqual([
      "defuncion",
      "traslado",
      "alta_voluntaria",
    ]);
    expect(tipo?.ayuda).toContain("no puede irse de alta ni pasar a otro servicio");
    const sin = pasosEgreso({}, { ...c, pendientes: [{ id: "p2", texto: "Curación" }] }, {});
    expect(sin.find((p) => p.id === "tipo")?.opciones?.map((o) => o.valor)).toContain("alta");
    expect(EGRESOS_PESE_AL_PRIORITARIO.every((t) => salePeseAlPrioritario(t))).toBe(true);
    expect(salePeseAlPrioritario("alta")).toBe(false);
    expect(salePeseAlPrioritario("cambio_servicio")).toBe(false);
    expect(salePeseAlPrioritario(null)).toBe(false);
    expect(notaPrioritarioAlEgreso("alta_voluntaria")).toBe("no se completó (alta voluntaria)");
    expect(notaPrioritarioAlEgreso("traslado")).toBe("no se completó (traslado a otra unidad)");
    expect(notaPrioritarioAlEgreso("alta")).toBeNull();
  });
  it("defunción se abre ya elegida desde el aviso «No puede salir del censo»", () => {
    expect(TIPOS_EGRESO_INICIAL).toContain("defuncion");
    expect(egresoPrecargado("en_evolucion", "defuncion")).toEqual({
      tipo: "defuncion",
      hora: AHORA_EGRESO,
    });
  });
});

describe("«Con foto» al egreso (1315; 26 dic)", () => {
  const c = (sinSuFoto: boolean): ContextoEgreso => ({
    estado: "en_evolucion",
    ambulanciaSugerida: false,
    diagnostico: "Fractura",
    pendientes: [
      { id: "p1", texto: "Cambiar férula", sinSuFoto },
      { id: "p2", texto: "Curación" },
    ],
  });
  it("«Ya se resolvieron» dice cuáles quedarán sin su foto, sin otra pregunta", () => {
    const a = { tipo: "alta", medio: "propios_medios", hora: AHORA_EGRESO };
    const con = pasosEgreso(a, c(true), {});
    const pend = con.find((p) => p.id === "pend");
    expect(pend?.opciones?.[0].descripcion).toBe("Quedará «sin la foto que pedía»: Cambiar férula");
    const sin = pasosEgreso(a, c(false), {});
    expect(sin.find((p) => p.id === "pend")?.opciones?.[0].descripcion).toBeUndefined();
    expect(con).toHaveLength(sin.length);
    const uno = pasosEgreso({ ...a, pend: "uno_por_uno" }, c(true), {});
    const hecho = (id: string) => uno.find((p) => p.id === id)?.opciones?.[0].descripcion;
    expect(hecho("pi_p1")).toBe("Quedará «sin la foto que pedía»");
    expect(hecho("pi_p2")).toBeUndefined();
  });
});

describe("al pasar la medianoche con el embudo abierto", () => {
  const ZONA = "America/Mexico_City"; // UTC−6
  const ANTES = new Date("2026-12-26T05:50:00Z"); // 23:50 del vie 25
  const DESPUES_DE_LAS_12 = new Date("2026-12-26T06:10:00Z"); // 00:10 del sáb 26
  const paso = (pasos: readonly PasoSalida[], id: string) => pasos.find((p) => p.id === id)!;

  it("traslado: el resumen dice el día en palabras, no «2026-12-25»", () => {
    const tf = (a: Respuestas, ahora: Date) =>
      textoRespuesta(paso(pasosTercerNivel(a, ahora, "", undefined, [], ZONA), "tf"), a);
    const hoy = { tf: "2026-12-25" };
    expect(tf(hoy, ANTES)).toMatch(/^Hoy · vie/);
    expect(tf(hoy, DESPUES_DE_LAS_12)).toBe("Ayer");
    expect(tf(hoy, new Date("2026-12-27T07:00:00Z"))).toBe("Antier");
    expect(tf(hoy, new Date("2026-12-28T07:00:00Z"))).toMatch(/^vie\b.*\b25\b.*dic/);
    // «Otra fecha» también.
    expect(tf({ tf: OTRA, tf_txt: "2027-01-08" }, ANTES)).toMatch(/^vie\b.*\b8\b.*ene/);
  });

  it("traslado: el mismo día se dice en la zona del hospital", () => {
    const a = { tf: "2026-12-26" };
    const en = (zona: string) =>
      textoRespuesta(paso(pasosTercerNivel(a, ANTES, "", undefined, [], zona), "tf"), a);
    expect(en("America/Mexico_City")).toMatch(/^Mañana · /);
    expect(en("Asia/Tokyo")).toMatch(/^Hoy · /);
  });

  // Ingresó ese día: solo podía ser hoy, no se preguntó el día.
  const c = {
    estado: "en_evolucion",
    pendientes: [],
    ingresoEn: "2026-12-25T15:00:00Z", // 09:00
    zona: ZONA,
  } as unknown as ContextoEgreso;
  const base = { tipo: "alta", medio: "propios", hora: OTRA } as Respuestas;
  const pasosA = (a: Respuestas, ahora: Date) => pasosEgreso(a, { ...c, ahora }, {});

  it("egreso: la hora ya escrita se queda, con su día", () => {
    const a = { ...base, hora_txt: "12:00" };
    expect(pasosA(a, ANTES).some((p) => p.id === "hora_dia")).toBe(false);
    const despues = pasosA(a, DESPUES_DE_LAS_12);
    expect(despues.some((p) => p.id === "hora_dia")).toBe(false);
    expect(paso(despues, "hora_txt").entrada!.validar!("12:00", a)).toBeNull();
    expect(paso(despues, "hora_txt").ayuda).toMatch(/^Ayer, viernes/);
    expect(textoRespuesta(paso(despues, "hora"), a)).toBe("ayer 12:00");
    expect(planEgreso(a, { ...c, ahora: DESPUES_DE_LAS_12 }).egresoEn).toBe(
      "2026-12-25T18:00:00.000Z",
    );
  });

  it("egreso: si la hora sirve para dos días, se pregunta cuál y la hora se conserva", () => {
    const ingreso = { ...c, ingresoEn: "2026-12-25T06:01:00Z" }; // 00:01 del 25
    const a = { ...base, hora_txt: "00:05" };
    const pasos = pasosEgreso(a, { ...ingreso, ahora: DESPUES_DE_LAS_12 }, {});
    expect(faltaContestar(pasos, a)?.id).toBe("hora_dia");
    expect(paso(pasos, "hora_txt").conserva).toBe("hora_dia");
  });
});

describe("egreso con cirugía programada (1475)", () => {
  const pre: Respuestas = { hora: AHORA_EGRESO };
  const pasos = (a: Respuestas, c: ContextoEgreso = egreso) =>
    pasosEgresoConCirugia({ ...pre, ...a }, c, pre);
  const falta = (a: Respuestas, c?: ContextoEgreso) =>
    faltaContestar(pasos(a, c), { ...pre, ...a })?.id ?? null;

  it("un motivo y a la hoja: ni «¿Cómo egresa?» ni «¿Cómo se va?» ni la hora se preguntan aparte", () => {
    expect(falta({})).toBe("qx");
    for (const qx of ["no_quiere", "alta_voluntaria", "no_necesita", "defuncion"])
      expect(falta({ qx }), qx).toBeNull();
  });

  it("el traslado pregunta la unidad que lo recibe; «Otra causa», cuál, y a qué servicio o el texto", () => {
    const c = { ...egreso, unidades: ["Hospital Uno"] };
    expect(falta({ qx: "traslado" }, c)).not.toBeNull();
    expect(falta({ qx: "otra_causa" })).toBe("qx_otra");
    expect(falta({ qx: "otra_causa", qx_otra: "otra" })).toBe("qx_causa");
    expect(falta({ qx: "otra_causa", qx_otra: "otra", qx_causa: "Se va a su pueblo" })).toBeNull();
    expect(falta({ qx: "otra_causa", qx_otra: "cambio_servicio" })).toBe("cs");
  });

  it("con el protocolo abierto, el motivo no se vuelve a preguntar", () => {
    const c = { ...egreso, protocoloPendiente: true };
    for (const a of [{ qx: "no_quiere" }, { qx: "otra_causa", qx_otra: "otra", qx_causa: "X" }])
      expect(ids(pasos(a, c))).not.toContain("sin_cirugia");
  });

  it("ningún paso depende de «¿Cómo egresa?», que aquí no existe", () => {
    for (const a of [{ qx: "traslado" }, { qx: "otra_causa", qx_otra: "cambio_servicio" }]) {
      const l = pasos(a);
      for (const p of l) if (p.depende) expect(ids(l)).toContain(p.depende);
    }
  });
});

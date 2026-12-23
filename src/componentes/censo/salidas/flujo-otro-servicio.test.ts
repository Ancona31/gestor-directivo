import { describe, expect, it } from "vitest";
import {
  DESPUES,
  MISMA,
  OTRA,
  AHORA_EGRESO,
  camaDeRegreso,
  camaDestinoElegida,
  egresoPrecargado,
  faltaContestar,
  liberaCama,
  pasoCargoOtroServicio,
  pasosCama,
  pasosEgreso,
  pasosOtroServicio,
  pasosDetener,
  pasosRegresa,
  pasosRequiereCirugia,
  planDetencion,
  preguntaMaterial,
  planEgreso,
  planOtroServicio,
  pasosSalida,
  planSalida,
  textoConfirmarEgreso,
  textoRespuesta,
  type ContextoEgreso,
} from "./flujo-salidas";

const ids = (p: { id: string }[]) => p.map((x) => x.id);

describe("pasa a otro servicio", () => {
  const ctx = {
    servicios: ["Cardiología", "Medicina interna"],
    camaActual: "101",
    camaAjena: false,
  };
  it("servicio del catálogo, motivo y cama (conserva o la del otro servicio)", () => {
    expect(ids(pasosOtroServicio({}, "", undefined, ctx))).toEqual(["os", "om", "ou"]);
    const p = pasosOtroServicio({}, "", undefined, ctx)[0];
    expect(p.opciones?.map((o) => o.titulo)).toEqual([
      "Cardiología",
      "Medicina interna",
      "Otro servicio",
    ]);
    expect(ids(pasosOtroServicio({ os: OTRA, ou: OTRA }, "", undefined, ctx))).toEqual([
      "os",
      "os_txt",
      "om",
      "ou",
      "ou_txt",
    ]);
  });
  it("conserva su cama: no libera; a una cama del otro servicio: libera la de Ortopedia", () => {
    const conserva = { os: "Cardiología", om: "Infarto", ou: "conserva" };
    expect(planOtroServicio(conserva)).toEqual({
      tipo: "otro_servicio",
      servicio: "Cardiología",
      motivo: "Infarto",
      conserva: true,
      cama: undefined,
    });
    expect(liberaCama(conserva, ctx)).toBeNull();
    const otra = { ...conserva, ou: OTRA, ou_txt: "uc-3" };
    expect(planOtroServicio(otra)).toMatchObject({ conserva: false, cama: "UC-3" });
    expect(liberaCama(otra, ctx)).toBe("101");
    // "No sé la cama": va a una cama del otro servicio sin anotar (Sin cama).
    const nose = { ...conserva, ou: OTRA, ou_txt: DESPUES };
    expect(planOtroServicio(nose)).toMatchObject({ conserva: false, cama: undefined });
    expect(textoRespuesta(pasosOtroServicio(nose, "", undefined, ctx)[3], nose)).toBe(
      "Sin cama · queda pendiente anotarla",
    );
    // Ya en cama ajena: no hay cama de Ortopedia que liberar.
    expect(liberaCama(otra, { ...ctx, camaAjena: true })).toBeNull();
  });
  it("sin catálogo usa los de fábrica", () => {
    expect(pasosOtroServicio({})[0].opciones?.length).toBeGreaterThan(2);
  });
});

describe("regresa a Ortopedia", () => {
  it("«se queda en la misma» solo si conservó su cama de Ortopedia", () => {
    const conserva = pasosRegresa({}, ["102", "103"], {
      cama: "101",
      camaAjena: false,
      servicio: "Cardiología",
    });
    expect(conserva[0].opciones?.map((o) => o.valor)).toEqual([
      MISMA,
      "102",
      "103",
      OTRA,
      "__espera",
    ]);
    const ajena = pasosRegresa({}, ["102"], {
      cama: "MI-214",
      camaAjena: true,
      servicio: "Medicina interna",
    });
    expect(ajena[0].opciones?.map((o) => o.valor)).toEqual(["102", OTRA, "__espera"]);
    expect(ajena[0].ayuda).toContain("en MI-214");
  });
  it("lo elegido: la misma, una cama, otra escrita o en espera", () => {
    expect(camaDeRegreso({}, { valor: MISMA, titulo: "" })).toEqual({ misma: true });
    expect(camaDeRegreso({}, { valor: "102", titulo: "" })).toEqual({ misma: false, cama: "102" });
    expect(camaDeRegreso({ c: OTRA, c_txt: " 215 " })).toEqual({ misma: false, cama: "215" });
    expect(camaDeRegreso({}, { valor: "__espera", titulo: "" })).toEqual({
      misma: false,
      cama: null,
    });
  });
  it("cambio de cama de un paciente en otro servicio: se escribe o «No sé»", () => {
    const p = pasosCama({}, ["102"], "MI-214", true);
    expect(p[0].opciones?.map((o) => o.valor)).toEqual([OTRA, "__espera"]);
  });
});

describe("programar cirugía: «Algo lo detiene» (sin pregunta)", () => {
  it("material se guarda en un toque; piel y otro piden el texto; sin «Sin tiempo quirúrgico»", () => {
    const p = pasosDetener({});
    expect(ids(p)).toEqual(["motivo"]);
    expect(p[0].opciones?.map((o) => [o.valor, Boolean(o.inmediata)])).toEqual([
      ["material", true],
      ["piel_infeccion", false],
      ["otro", false],
    ]);
    expect(ids(pasosDetener({ motivo: "piel_infeccion" }))).toEqual(["motivo", "motivo_txt"]);
    expect(ids(pasosDetener({ motivo: "otro" }))).toEqual(["motivo", "motivo_txt"]);
  });
  it("sin texto no se sigue en piel u otro", () => {
    const a = { motivo: "otro" };
    expect(faltaContestar(pasosDetener(a), a)?.id).toBe("motivo_txt");
  });
  it("plan: el motivo y, si lo pide, el texto limpio", () => {
    expect(planDetencion({}, "material")).toEqual({ motivo: "material", texto: undefined });
    expect(planDetencion({ motivo: "piel_infeccion", motivo_txt: "  curación diaria " })).toEqual({
      motivo: "piel_infeccion",
      texto: "curación diaria",
    });
  });
});

describe("¿manejo conjunto o pasa a su cargo? (0556)", () => {
  it("dos salidas; «Pasa a su cargo» se elige en un toque (lleva al egreso)", () => {
    const p = pasoCargoOtroServicio();
    expect(p.id).toBe("cargo");
    expect(p.opciones?.map((o) => o.valor)).toEqual(["conjunto", "pasa"]);
    expect(p.opciones?.find((o) => o.valor === "pasa")?.inmediata).toBe(true);
    expect(p.opciones?.find((o) => o.valor === "conjunto")?.inmediata).toBeFalsy();
    expect(pasoCargoOtroServicio("Medicina Interna").ayuda).toBe(
      "Ahora: manejo conjunto con Medicina Interna.",
    );
  });
});

describe("egreso por cambio de servicio («pasa a su cargo», 0556)", () => {
  const c: ContextoEgreso = {
    estado: "en_evolucion",
    ambulanciaSugerida: false,
    diagnostico: "Fractura de C6",
    pendientes: [],
    servicios: ["Cardiología", "Medicina Interna"],
    camaActual: "230",
    ahora: new Date("2026-12-04T18:00:00Z"),
  };

  it("desde la marca llega con el servicio ya elegido: solo pregunta la cama, sin «¿Cómo se va?»", () => {
    const pre = egresoPrecargado("en_evolucion", "cambio_servicio", "Medicina Interna");
    expect(pre).toEqual({ tipo: "cambio_servicio", cs: "Medicina Interna", hora: AHORA_EGRESO });
    const pasos = pasosEgreso(pre, c, pre);
    expect(ids(pasos)).toEqual(["tipo", "cs", "cc", "hora"]);
    expect(ids(pasos)).not.toContain("medio");
    expect(faltaContestar(pasos, pre)?.id).toBe("cc");
    const cama = pasos.find((x) => x.id === "cc");
    expect(cama?.opciones?.[0]).toMatchObject({ valor: "misma", sugerida: true });
    expect(cama?.opciones?.[0].descripcion).toBe("Sigue en la 230");
  });

  it("un servicio fuera del catálogo (el del manejo conjunto) aparece como opción", () => {
    const pre = egresoPrecargado("en_evolucion", "cambio_servicio", "Neurocirugía");
    const cs = pasosEgreso(pre, c, pre).find((x) => x.id === "cs");
    expect(cs?.opciones?.[0].valor).toBe("Neurocirugía");
  });

  it("se queda en su cama: destino = servicio, cama = la suya; sin medio", () => {
    const a = { tipo: "cambio_servicio", cs: "Medicina Interna", cc: "misma", hora: AHORA_EGRESO };
    expect(planEgreso(a, c)).toMatchObject({
      tipo: "cambio_servicio",
      destino: "Medicina Interna",
      cama: "230",
      medio: undefined,
    });
    expect(textoConfirmarEgreso(a)).toBe("Egresar · pasa a Medicina Interna");
  });

  it("otra cama escrita (en mayúsculas) o «No sé la cama»", () => {
    expect(camaDestinoElegida({ cc: OTRA, cc_txt: " mi-214 " }, c)).toBe("MI-214");
    expect(camaDestinoElegida({ cc: OTRA, cc_txt: DESPUES }, c)).toBeNull();
    const a = { tipo: "cambio_servicio", cs: OTRA, cs_txt: "Hematología", cc: OTRA };
    expect(ids(pasosEgreso(a, c, {}))).toEqual(["tipo", "cs", "cs_txt", "cc", "cc_txt", "hora"]);
    expect(planEgreso({ ...a, cc_txt: DESPUES }, c)).toMatchObject({
      destino: "Hematología",
      cama: null,
    });
  });

  it("sin cama actual no ofrece «Se queda en su cama»", () => {
    const cc = pasosEgreso({ tipo: "cambio_servicio" }, { ...c, camaActual: null }, {}).find(
      (x) => x.id === "cc",
    );
    expect(cc?.opciones?.map((o) => o.valor)).toEqual([OTRA]);
    expect(cc?.opciones?.[0].sugerida).toBe(true);
  });
});

describe("el operado que sale a cargo de otro servicio (Ángel, 4 dic; u2 D1)", () => {
  // «Operado por ortopedia ya es de ortopedia: siempre es manejo conjunto hasta que el paciente
  // deje el hospital». Sin la pregunta «¿Manejo conjunto o pasa a su cargo?» y sin egreso.
  const c = {
    sugerirHb: false,
    sangradoMl: null,
    cirugiaMayor: false,
    prealtaEstimada: null,
    ahora: new Date("2026-12-04T12:00:00Z"),
    otroServicio: { servicios: ["Cardiología"], camaActual: "101", camaAjena: false },
  };
  const a = {
    salida: "en_evolucion",
    motivo: "A cargo de otro servicio",
    s_os: "Cardiología",
    s_om: "Infarto",
  };

  it("no pregunta «¿Manejo conjunto o pasa a su cargo?»: es manejo conjunto", () => {
    const pasos = pasosSalida(a, c);
    expect(ids(pasos)).not.toContain("cargo");
    expect(ids(pasos).some((x) => x.endsWith("cargo"))).toBe(false);
    expect(ids(pasos)).toContain("s_os");
  });

  it("el plan inicia el manejo conjunto (otro_servicio) y no egresa", () => {
    const ops = planSalida(a, c);
    expect(ops.map((o) => o.tipo)).toEqual(["salida", "otro_servicio"]);
    expect(ops[1]).toMatchObject({ servicio: "Cardiología", motivo: "Infarto" });
    expect(JSON.stringify(ops)).not.toMatch(/egreso|cambio_servicio/);
  });
});

describe("¿Requiere material? al quedar para cirugía (0968)", () => {
  it("otro servicio que se opera e «Iniciar protocolo» la preguntan; ya contestada, no", () => {
    // «¿Va a requerir cirugía?» Sí → «¿Requiere material?» (un toque más); No guarda en ese toque.
    expect(ids(pasosRequiereCirugia({}))).toEqual(["r"]);
    expect(ids(pasosRequiereCirugia({ r: "si" }))).toEqual(["r", "material"]);
    expect(pasosRequiereCirugia({ r: "si" })[1].pregunta).toBe(
      "¿Requiere material de osteosíntesis?",
    );
    expect(
      pasosRequiereCirugia({})
        .at(0)
        ?.opciones?.find((o) => o.valor === "si")?.inmediata,
    ).toBe(false);
    expect(ids(pasosRequiereCirugia({ r: "no" }))).toEqual(["r"]);
    // Ya contestada en la estancia (Sí o No): no se vuelve a preguntar y «Sí» guarda en ese toque.
    for (const ya of [true, false]) {
      expect(ids(pasosRequiereCirugia({ r: "si" }, ya))).toEqual(["r"]);
      expect(pasosRequiereCirugia({}, ya)[0].opciones?.[0].inmediata).toBe(true);
    }
    // «Iniciar protocolo quirúrgico» usa la misma regla.
    expect(preguntaMaterial(null)).toBe(true);
    expect(preguntaMaterial(false)).toBe(false);
    expect(preguntaMaterial(true)).toBe(false);
  });
});

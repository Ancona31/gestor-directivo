import { describe, expect, it } from "vitest";
import {
  DESPUES,
  MISMA,
  OTRA,
  camaDeRegreso,
  faltaContestar,
  liberaCama,
  pasosCama,
  pasosOtroServicio,
  pasosProgramar,
  pasosRegresa,
  planCondicion,
  planOtroServicio,
  textoRespuesta,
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

describe("programar cirugía", () => {
  it("Sí guarda en un toque; No pregunta qué hizo falta y quién lo pidió", () => {
    expect(ids(pasosProgramar({}))).toEqual(["apto"]);
    expect(pasosProgramar({})[0].opciones?.find((o) => o.valor === "si")?.inmediata).toBe(true);
    expect(ids(pasosProgramar({ apto: "no" }))).toEqual(["apto", "falta", "pidio"]);
    expect(ids(pasosProgramar({ apto: "no", falta: "material,otro", pidio: OTRA }))).toEqual([
      "apto",
      "falta",
      "falta_txt",
      "pidio",
      "pidio_txt",
    ]);
    // Ya condicionado o confirmado: empieza en lo que hizo falta.
    expect(ids(pasosProgramar({}, true))).toEqual(["falta", "pidio"]);
  });
  it("lo que hizo falta es multiselección: sin marcar no se sigue", () => {
    const pasos = pasosProgramar({ apto: "no", falta: "" });
    expect(faltaContestar(pasos, { apto: "no", falta: "" })?.id).toBe("falta");
    expect(textoRespuesta(pasos[1], { falta: "mas_laboratorios,material" })).toBe(
      "Más laboratorios, Material no disponible",
    );
  });
  it("plan: faltantes, otro escrito y quién lo pidió (opcional)", () => {
    expect(
      planCondicion({
        apto: "no",
        falta: "mas_laboratorios,otro",
        falta_txt: " Eco ",
        pidio: "anestesiologia",
      }),
    ).toEqual({
      faltantes: ["mas_laboratorios", "otro"],
      otro: "Eco",
      pidio: "anestesiologia",
      pidioOtro: undefined,
    });
    expect(planCondicion({ falta: "material", pidio: DESPUES })).toEqual({
      faltantes: ["material"],
      otro: undefined,
      pidio: undefined,
      pidioOtro: undefined,
    });
    expect(
      planCondicion({ falta: "material", pidio: OTRA, pidio_txt: "Cardiología" }),
    ).toMatchObject({ pidio: "otro", pidioOtro: "Cardiología" });
  });
});

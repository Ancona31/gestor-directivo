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
  pasosDetener,
  pasosRegresa,
  planDetencion,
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

describe("programar cirugía: «Algo lo detiene» (sin pregunta)", () => {
  it("material y tiempo se guardan en un toque; piel y otro piden el texto", () => {
    const p = pasosDetener({});
    expect(ids(p)).toEqual(["motivo"]);
    expect(p[0].opciones?.map((o) => [o.valor, Boolean(o.inmediata)])).toEqual([
      ["material", true],
      ["tiempo_quirurgico", true],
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

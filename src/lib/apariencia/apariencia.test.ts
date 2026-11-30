import { describe, expect, it } from "vitest";
import {
  APARIENCIA_DE_FABRICA,
  ajustarIntensidad,
  deFilaBase,
  fondoClaro,
  fondoOscuro,
  guionApariencia,
  leerApariencia,
  mezclar,
  rutaDeFabrica,
  serializarApariencia,
  type PreferenciaApariencia,
} from "./apariencia";
import { aparienciaParaRuta, aplicarEnDocumento } from "./cliente";

/** Lo mínimo de `document` que tocan el guion y el aplicador. */
function documentoFalso(cookie = "") {
  const atributos = new Map<string, string>();
  const estilo = new Map<string, string>();
  const metas = [
    { media: "(prefers-color-scheme: light)", content: "#f2f2f7" },
    { media: "(prefers-color-scheme: dark)", content: "#000000" },
  ].map((m) => ({
    attrs: new Map(Object.entries(m)),
    getAttribute(n: string) {
      return this.attrs.get(n) ?? null;
    },
    setAttribute(n: string, v: string) {
      this.attrs.set(n, v);
    },
  }));
  return {
    cookie,
    documentElement: {
      getAttribute: (n: string) => atributos.get(n) ?? null,
      setAttribute: (n: string, v: string) => void atributos.set(n, v),
      style: {
        getPropertyValue: (n: string) => estilo.get(n) ?? "",
        setProperty: (n: string, v: string) => void estilo.set(n, v),
      },
    },
    querySelectorAll: () => metas,
    estado: () => ({
      tema: atributos.get("data-tema"),
      apariencia: atributos.get("data-apariencia"),
      k: estilo.get("--k"),
      metas: metas.map((m) => m.attrs.get("content")),
    }),
  };
}

function correrGuion(ruta: string, cookie: string) {
  const d = documentoFalso(cookie);
  new Function("document", "location", guionApariencia())(d, { pathname: ruta });
  return d.estado();
}

function correrAplicador(ruta: string, cookie: string) {
  const d = documentoFalso(cookie);
  const doc = d as unknown as Document;
  aplicarEnDocumento(aparienciaParaRuta(ruta, doc), doc);
  return d.estado();
}

describe("cookie espejo", () => {
  it("ida y vuelta", () => {
    const p: PreferenciaApariencia = { tema: "verde", intensidad: 120, apariencia: "oscura" };
    expect(serializarApariencia(p)).toBe("verde.120.oscura");
    expect(leerApariencia("verde.120.oscura")).toEqual(p);
    expect(leerApariencia(encodeURIComponent("piedra.40.clara")).tema).toBe("piedra");
  });

  it("cualquier cosa rara vuelve a la de fábrica", () => {
    for (const v of [
      undefined,
      "",
      "morado.100.clara",
      "verde.102.clara",
      "verde.150.clara",
      "verde.35.clara",
      "verde.100.sepia",
      "verde",
      "<script>",
    ])
      expect(leerApariencia(v)).toEqual(APARIENCIA_DE_FABRICA);
  });

  it("de fábrica: Actual al 100 %, automática", () => {
    expect(APARIENCIA_DE_FABRICA).toEqual({
      tema: "actual",
      intensidad: 100,
      apariencia: "automatica",
    });
  });

  it("la fila de la base", () => {
    expect(deFilaBase({ tema_claro: "acero", intensidad: 80, apariencia: "clara" })).toEqual({
      tema: "acero",
      intensidad: 80,
      apariencia: "clara",
    });
    expect(deFilaBase(null)).toEqual(APARIENCIA_DE_FABRICA);
    expect(deFilaBase({ tema_claro: "x", intensidad: 80, apariencia: "clara" })).toEqual(
      APARIENCIA_DE_FABRICA,
    );
  });
});

describe("intensidad", () => {
  it("al paso de 5 y dentro de 40–140", () => {
    expect(ajustarIntensidad(102)).toBe(100);
    expect(ajustarIntensidad(103)).toBe(105);
    expect(ajustarIntensidad(10)).toBe(40);
    expect(ajustarIntensidad(999)).toBe(140);
    expect(ajustarIntensidad(Number.NaN)).toBe(100);
  });
});

describe("color de la barra del sistema (igual que --t-fondo)", () => {
  it("mezcla en sRGB como color-mix", () => {
    expect(mezclar("#000000", "#ffffff", 50)).toBe("#808080");
    expect(mezclar("#2f6a50", "#f5f7f5", 0)).toBe("#f5f7f5");
  });
  it("por tema e intensidad", () => {
    expect(fondoClaro(APARIENCIA_DE_FABRICA)).toBe("#f2f2f7");
    // Verde al 100 %: #F5F7F5 + 9 % de #2F6A50 (#E3EAE6, igual que la maqueta).
    expect(fondoClaro({ tema: "verde", intensidad: 100, apariencia: "clara" })).toBe("#e3eae6");
  });
});

describe("pareja oscura (igual que --o-fondo)", () => {
  it("casi negro teñido en los temas nuevos; negro en el Actual", () => {
    expect(fondoOscuro(APARIENCIA_DE_FABRICA)).toBe("#000000");
    // Maqueta: #030605 + 16 % de #0F3324 ≈ #050D0A.
    expect(fondoOscuro({ tema: "verde", intensidad: 100, apariencia: "oscura" })).toBe("#050d0a");
    expect(fondoOscuro({ tema: "acero", intensidad: 100, apariencia: "oscura" })).toBe("#050c0e");
    expect(fondoOscuro({ tema: "piedra", intensidad: 100, apariencia: "oscura" })).toBe("#0c0a08");
  });
  it("una sola intensidad para los dos modos; el Actual oscuro no la sigue", () => {
    expect(fondoOscuro({ tema: "actual", intensidad: 140, apariencia: "oscura" })).toBe("#000000");
    expect(fondoOscuro({ tema: "verde", intensidad: 40, apariencia: "oscura" })).not.toBe(
      fondoOscuro({ tema: "verde", intensidad: 140, apariencia: "oscura" }),
    );
  });
});

describe("pantallas de fábrica", () => {
  it("las públicas, sin sesión", () => {
    for (const r of ["/entrar", "/entrar/verificar", "/sin-acceso", "/instalar", "/e/abc"])
      expect(rutaDeFabrica(r)).toBe(true);
    for (const r of ["/hoy", "/censo", "/tema", "/jefatura", "/desbloquear", "/escuela"])
      expect(rutaDeFabrica(r)).toBe(false);
  });
});

describe("guion del <head> y aplicador de cliente hacen lo mismo", () => {
  const casos: [string, string][] = [
    ["/hoy", "gd_apariencia=verde.120.clara"],
    ["/censo", "otra=1; gd_apariencia=piedra.40.oscura; mas=2"],
    ["/hoy", "gd_apariencia=acero.140.automatica"],
    ["/hoy", ""],
    ["/hoy", "gd_apariencia=morado.100.clara"],
    ["/entrar", "gd_apariencia=verde.120.oscura"],
    ["/sin-acceso", "gd_apariencia=acero.60.clara"],
  ];
  it.each(casos)("%s con «%s»", (ruta, cookie) => {
    expect(correrGuion(ruta, cookie)).toEqual(correrAplicador(ruta, cookie));
  });

  it("aplica la preferencia de la cookie", () => {
    expect(correrGuion("/hoy", "gd_apariencia=verde.120.clara")).toEqual({
      tema: "verde",
      apariencia: "clara",
      k: "1.2",
      metas: [fondoClaro({ tema: "verde", intensidad: 120, apariencia: "clara" })].concat(
        fondoClaro({ tema: "verde", intensidad: 120, apariencia: "clara" }),
      ),
    });
  });

  it("en las pantallas sin sesión, la de fábrica", () => {
    expect(correrGuion("/entrar", "gd_apariencia=verde.120.oscura")).toEqual({
      tema: "actual",
      apariencia: "automatica",
      k: "1",
      metas: ["#f2f2f7", "#000000"],
    });
  });

  it("no se rompe sin document.cookie legible", () => {
    const d = documentoFalso();
    Object.defineProperty(d, "cookie", {
      get() {
        throw new Error("bloqueada");
      },
    });
    expect(() =>
      new Function("document", "location", guionApariencia())(d, { pathname: "/hoy" }),
    ).not.toThrow();
  });
});

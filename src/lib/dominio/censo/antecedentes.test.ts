import { describe, expect, it } from "vitest";
import {
  antecedenteDe,
  aplicarCambio,
  avisoAnotado,
  fichasDe,
  pideConfirmar,
  mismaLista,
  resumenAntecedentes,
  sigueComoLoPuse,
  sinContestarDe,
  textoAnotado,
  textoCambio,
  textoConfirmar,
} from "./antecedentes";
import type { TipoPendiente } from "./tipos";

const p = (extra: object = {}, abiertas: TipoPendiente[] = []) => ({
  paciente: { alergias: [] as string[], sin_alergias_conocidas: false },
  comorbilidades: [] as string[],
  anticoagulante: false,
  anticoagulante_detalle: null,
  pendientes: abiertas.map((tipo) => ({ id: tipo, tipo })),
  antecedentes_sin_contestar: sinContestarDe(
    abiertas.map((tipo) => ({ tipo })),
    [],
  ),
  ...extra,
});

describe("lo anotado, como lo lee la base", () => {
  it("sin preguntar, contestado que no y con algo", () => {
    expect(antecedenteDe(p({}, ["preguntar_alergias"]), "alergias")).toEqual({
      anotado: null,
      pendienteId: "preguntar_alergias",
    });
    // Alergias sin respuesta sigue «sin preguntar» aunque su pregunta se haya cerrado.
    expect(antecedenteDe(p(), "alergias").anotado).toBeNull();
    expect(
      antecedenteDe(p({ paciente: { alergias: [], sin_alergias_conocidas: true } }), "alergias")
        .anotado,
    ).toEqual([]);
    expect(antecedenteDe(p({}, ["preguntar_cronicas"]), "cronicas").anotado).toBeNull();
    expect(antecedenteDe(p(), "cronicas").anotado).toEqual([]);
    expect(antecedenteDe(p(), "anticoagulante").anotado).toEqual([]);
    expect(antecedenteDe(p({ anticoagulante: true }), "anticoagulante").anotado).toEqual([
      "Sin especificar",
    ]);
  });

  it("una pregunta oculta nunca se lee como «no»", () => {
    // La lectura traía la pregunta abierta y la pantalla la escondió al contestarse.
    const leido = p({}, ["preguntar_cronicas", "preguntar_anticoagulante"]);
    const oculta = { ...leido, pendientes: [] };
    for (const q of ["cronicas", "anticoagulante"] as const) {
      expect(antecedenteDe(oculta, q)).toEqual({ anotado: null, pendienteId: null });
      // Si no se sabe qué falta por contestar, tampoco.
      expect(
        antecedenteDe({ ...p(), antecedentes_sin_contestar: undefined }, q).anotado,
      ).toBeNull();
    }
  });

  it("cerrada con «No aplica»: nadie contestó, y lo anotado se sigue viendo", () => {
    expect(sinContestarDe([{ tipo: "preguntar_alergias" }], ["cronicas"])).toEqual([
      "alergias",
      "cronicas",
    ]);
    expect(sinContestarDe([], undefined)).toBeUndefined();
    const x = p({ antecedentes_sin_contestar: ["cronicas", "anticoagulante"] });
    expect(antecedenteDe(x, "cronicas").anotado).toBeNull();
    expect(antecedenteDe(x, "anticoagulante").anotado).toBeNull();
    expect(antecedenteDe({ ...x, comorbilidades: ["diabetes"] }, "cronicas").anotado).toEqual([
      "diabetes",
    ]);
  });
});

describe("cada toque", () => {
  it("agregar suma sin confirmar; quitar y «ninguna» con algo anotado, confirman", () => {
    const hay = ["Penicilina"];
    const latex = { tipo: "agregar", valor: "Látex" } as const;
    expect(aplicarCambio("alergias", hay, latex)).toEqual(["Penicilina", "Látex"]);
    expect(aplicarCambio("alergias", null, latex)).toEqual(["Látex"]);
    expect(pideConfirmar("alergias", hay, latex)).toBe(false);
    expect(pideConfirmar("alergias", hay, { tipo: "quitar", valor: "Penicilina" })).toBe(true);
    expect(pideConfirmar("cronicas", ["diabetes"], { tipo: "ninguna" })).toBe(true);
    expect(pideConfirmar("alergias", null, { tipo: "ninguna" })).toBe(false);
    expect(pideConfirmar("alergias", [], { tipo: "ninguna" })).toBe(false);
  });

  it("quitar lo último queda sin preguntar; «ninguna» solo si se toca", () => {
    const quitar = { tipo: "quitar", valor: "Penicilina" } as const;
    expect(aplicarCambio("alergias", ["Penicilina"], quitar)).toBeNull();
    expect(aplicarCambio("alergias", ["Penicilina", "Látex"], quitar)).toEqual(["Látex"]);
    expect(aplicarCambio("alergias", null, quitar)).toBeNull();
    expect(aplicarCambio("alergias", [], quitar)).toEqual([]);
    expect(aplicarCambio("alergias", ["Penicilina"], { tipo: "ninguna" })).toEqual([]);
    expect(aplicarCambio("alergias", null, { tipo: "confirmar" })).toBeNull();
    expect(sigueComoLoPuse(null, quitar)).toBe(true);
    expect(sigueComoLoPuse(null, { tipo: "ninguna" })).toBe(false);
    expect(avisoAnotado("alergias", null, quitar)).toBe(
      "Se quitó Penicilina. Alergias: Sin preguntar",
    );
  });

  it("el anticoagulante es uno: elegir otro lo cambia, sin confirmar", () => {
    expect(
      aplicarCambio("anticoagulante", ["Apixabán"], { tipo: "agregar", valor: "Warfarina" }),
    ).toEqual(["Warfarina"]);
    expect(pideConfirmar("anticoagulante", ["Apixabán"], { tipo: "ninguna" })).toBe(false);
  });
});

describe("cómo se dice", () => {
  it("la respuesta, con el detalle de «otra»", () => {
    expect(textoAnotado("alergias", null)).toBe("Sin preguntar");
    expect(textoAnotado("alergias", [])).toBe("Sin alergias conocidas");
    expect(textoAnotado("cronicas", ["hipertension", "otra"], "EPOC")).toBe(
      "Hipertensión, Otra: EPOC",
    );
    expect(textoAnotado("anticoagulante", [])).toBe("No toma");
  });

  it("la confirmación enseña lo que hay y con qué se queda", () => {
    expect(
      textoConfirmar("alergias", ["Penicilina", "Látex"], { tipo: "quitar", valor: "Penicilina" }),
    ).toEqual({
      pregunta: "¿Quitar «Penicilina»?",
      yaTiene: "Ya tiene: Penicilina, Látex.",
      quitar: "Quitar",
      dejar: "Dejarla",
    });
    expect(
      textoConfirmar("alergias", ["Penicilina"], { tipo: "quitar", valor: "Penicilina" }).yaTiene,
    ).toBe("Ya tiene: Penicilina. Quedará «Sin preguntar» y su pregunta se abre otra vez.");
    expect(textoConfirmar("cronicas", ["diabetes", "tiroides"], { tipo: "ninguna" })).toEqual({
      pregunta: "¿Poner «Sin enfermedades crónicas»?",
      yaTiene: "Ya tiene: Diabetes, Tiroides.",
      quitar: "Quitarlas",
      dejar: "Dejarlas",
    });
  });

  it("el aviso y las fichas, también con algo escrito fuera de la lista", () => {
    expect(avisoAnotado("alergias", ["Látex"], { tipo: "agregar", valor: "Látex" })).toBe(
      "Alergias: Látex",
    );
    expect(avisoAnotado("alergias", [], { tipo: "ninguna" })).toBe("Sin alergias conocidas");
    expect(avisoAnotado("anticoagulante", [], { tipo: "ninguna" })).toBe("Anticoagulante: No toma");
    // Al reintentar, dice lo que devolvió la base: otra persona ya la había quitado, o la regresó.
    const penicilina = { tipo: "agregar", valor: "Penicilina" } as const;
    expect(avisoAnotado("alergias", [], penicilina)).toBe(
      "Ya cambió. Alergias: Sin alergias conocidas",
    );
    expect(avisoAnotado("alergias", null, penicilina)).toBe("Ya cambió. Alergias: Sin preguntar");
    expect(avisoAnotado("alergias", ["Penicilina"], { tipo: "quitar", valor: "Penicilina" })).toBe(
      "Ya cambió. Alergias: Penicilina",
    );
    expect(sigueComoLoPuse(["Látex"], { tipo: "ninguna" })).toBe(false);
    expect(sigueComoLoPuse(["Látex"], { tipo: "confirmar" })).toBe(true);
    // Las mismas y en el mismo orden antes y después de marcar.
    const titulos = (h: string[] | null) => fichasDe("alergias", h).map((x) => x.titulo);
    expect(titulos(["Látex"])).toEqual(titulos(null));
    const f = fichasDe("alergias", ["Mariscos"]);
    expect(f[0]).toEqual({ valor: null, titulo: "Ninguna", marcada: false });
    expect(f.at(-1)).toEqual({ valor: "Mariscos", titulo: "Mariscos", marcada: true });
  });

  it("lo que falta por guardar se dice por su nombre", () => {
    expect(textoCambio("cronicas", { tipo: "agregar", valor: "hipertension" })).toBe(
      "Hipertensión",
    );
    expect(textoCambio("alergias", { tipo: "quitar", valor: "Látex" })).toBe("quitar Látex");
    expect(textoCambio("anticoagulante", { tipo: "ninguna" })).toBe("No toma");
    expect(mismaLista(["a", "b"], ["b", "a"])).toBe(true);
    expect(mismaLista(null, [])).toBe(false);
  });

  it("la sección plegada dice qué falta, o lo que hay", () => {
    expect(resumenAntecedentes(p({}, ["preguntar_cronicas"]))).toBe(
      "Sin preguntar: alergias, enfermedades crónicas",
    );
    const sin = { paciente: { alergias: [], sin_alergias_conocidas: true } };
    expect(resumenAntecedentes(p(sin))).toBe("Sin antecedentes");
    expect(resumenAntecedentes(p({ ...sin, comorbilidades: ["diabetes"] }))).toBe("Diabetes");
  });
});

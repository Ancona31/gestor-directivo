import { describe, expect, it } from "vitest";
import type { Adjunto } from "./laboratorios";
import {
  decisionDelResultado,
  estudioContestado,
  estudiosImagenDe,
  fotosDeEstudio,
  lineaDeEstudio,
  momentoDeFoto,
  motivoOtroValido,
  resumenDeVistas,
  ultimaPorVista,
  vistaValida,
} from "./estudios-de-imagen";

const adj = (x: Partial<Adjunto>): Adjunto => ({
  id: x.id ?? "a",
  archivo_id: "f",
  estancia_id: "e",
  tipo: "estudio",
  modalidad: "rx",
  descripcion: null,
  titulo: null,
  fecha: "2026-12-18",
  paginas: null,
  mime: "image/jpeg",
  bytes: 1000,
  subido_en: "2026-12-18T10:00:00Z",
  creado_en: "2026-12-18T10:00:00Z",
  version: 1,
  creado_por: null,
  anulado_en: null,
  anulado_motivo: null,
  ...x,
});

describe("fotos del estudio de imagen (1129)", () => {
  it("vista y tipo: AP y lateral son de radiografía; el corte, de TAC o resonancia", () => {
    expect(vistaValida("ap", "rx")).toBe(true);
    expect(vistaValida("lateral", "tac")).toBe(false);
    expect(vistaValida("corte", "rm")).toBe(true);
    expect(vistaValida("corte", "rx")).toBe(false);
  });

  it("el momento: lo dice la base; en las fotos de antes, el pendiente", () => {
    expect(momentoDeFoto(adj({ momento: "resultado", pendiente_tipo: "rx_control" }))).toBe(
      "resultado",
    );
    expect(momentoDeFoto(adj({ pendiente_tipo: "rx_lesion" }))).toBe("lesion");
    expect(momentoDeFoto(adj({ pendiente_tipo: "rx_control" }))).toBe("control");
    expect(momentoDeFoto(adj({ pendiente_tipo: "rx_control", cirugia_id: "c" }))).toBe("resultado");
    expect(momentoDeFoto(adj({ pendiente_tipo: "rx_torax" }))).toBeNull();
    expect(momentoDeFoto(adj({ tipo: "documento", pendiente_tipo: "rx_lesion" }))).toBeNull();
  });

  it("la tarjeta lee las vigentes, AP, lateral y cortes en orden, y la última de cada vista", () => {
    const fotos = fotosDeEstudio([
      adj({ id: "c1", vista: "corte", modalidad: "tac", momento: "lesion" }),
      adj({ id: "l1", vista: "lateral", momento: "lesion" }),
      adj({ id: "a1", vista: "ap", momento: "lesion", creado_en: "2026-12-18T09:00:00Z" }),
      adj({ id: "a2", vista: "ap", momento: "lesion", creado_en: "2026-12-18T11:00:00Z" }),
      adj({ id: "x", vista: "ap", momento: "lesion", anulado_en: "2026-12-18T12:00:00Z" }),
      adj({ id: "r1", vista: "ap", momento: "resultado", cirugia_id: "c" }),
      adj({ id: "t", pendiente_tipo: "rx_torax" }),
    ]);
    expect(fotos.map((f) => f.adjunto.id)).toEqual(["a2", "r1", "a1", "l1", "c1"]);
    expect(fotos.find((f) => f.adjunto.id === "r1")?.cirugiaId).toBe("c");
    const antes = ultimaPorVista(fotos, "lesion");
    expect(antes.ap?.adjunto.id).toBe("a2");
    expect(antes.lateral?.adjunto.id).toBe("l1");
    expect(ultimaPorVista(fotos, "resultado").lateral).toBeUndefined();
  });

  it("en palabras, igual que la nota de cierre de la base", () => {
    expect(
      resumenDeVistas([
        { vista: "ap", modalidad: "rx" },
        { vista: "lateral", modalidad: "rx" },
      ]),
    ).toBe("Rx AP y lateral");
    expect(
      resumenDeVistas([
        { vista: "ap", modalidad: "rx" },
        { vista: "corte", modalidad: "tac" },
        { vista: "corte", modalidad: "tac" },
        { vista: "corte", modalidad: "rm" },
      ]),
    ).toBe("Rx AP · TAC, 2 cortes · Resonancia, 1 corte");
    expect(resumenDeVistas([{ vista: "lateral", modalidad: "rx" }])).toBe("Rx lateral");
  });

  it("contestado: con al menos una foto, sin estudio con motivo, no aplica o en espera", () => {
    expect(estudioContestado(null)).toBe(false);
    expect(estudioContestado({ decision: "fotos", vistas: [] })).toBe(false);
    expect(
      estudioContestado({ decision: "fotos", vistas: [{ vista: "ap", modalidad: "rx" }] }),
    ).toBe(true);
    expect(estudioContestado({ decision: "sin_estudio" })).toBe(false);
    expect(estudioContestado({ decision: "sin_estudio", motivo: "tomando" })).toBe(true);
    expect(estudioContestado({ decision: "sin_estudio", motivo: "otro", texto: "ab" })).toBe(false);
    expect(estudioContestado({ decision: "sin_estudio", motivo: "otro", texto: "abc" })).toBe(true);
    expect(estudioContestado({ decision: "no_aplica" })).toBe(true);
    expect(motivoOtroValido("x".repeat(81))).toBe(false);
    expect(lineaDeEstudio({ decision: "sin_estudio", motivo: "urgencia" })).toBe(
      "Sin estudio · Urgencia: no hubo tiempo · queda pendiente subirlo",
    );
    expect(
      estudiosImagenDe({
        decision: "fotos",
        vistas: [
          { vista: "corte", modalidad: "rm" },
          { vista: "ap", modalidad: "rx" },
        ],
      }),
    ).toEqual(["radiografia", "rm"]);
    expect(estudiosImagenDe({ decision: "no_aplica" })).toEqual([]);
  });

  it("resultado del cierre: lo elegido manda, si no las fotos, y sin nada no se toca", () => {
    expect(decisionDelResultado(null, 0)).toBeNull();
    expect(decisionDelResultado(null, 1)).toBe("fotos");
    expect(decisionDelResultado("en_espera", 2)).toBe("en_espera");
    expect(decisionDelResultado("no_aplica", 0)).toBe("no_aplica");
  });
});

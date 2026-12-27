import { describe, expect, it } from "vitest";
import type { Adjunto, FotosDePendiente } from "./laboratorios";
import {
  tipoPedido,
  controlElegido,
  controlPorOmision,
  decisionDelResultado,
  estudioContestado,
  estudiosImagenDe,
  huecoDeLesion,
  lineaDeEstudio,
  momentoDeFoto,
  motivoOtroValido,
  opcionesDePlaca,
  placasDelPaciente,
  proyeccionQueFalta,
  resumenDeVistas,
  vistaDe,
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

  it("la vista: la guardada; sin ella, TAC o resonancia es corte; la Rx de antes, sin vista", () => {
    expect(vistaDe(adj({ vista: "lateral" }))).toBe("lateral");
    expect(vistaDe(adj({ modalidad: "tac" }))).toBe("corte");
    expect(vistaDe(adj({ modalidad: "rm" }))).toBe("corte");
    expect(vistaDe(adj({}))).toBeNull();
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

// ── Las placas de la tarjeta ──────────────────────────────────────────────────────
// Datos de prueba ficticios.
function foto(id: string, subido: string, extra: Partial<Adjunto> = {}): Adjunto {
  return adj({ id, archivo_id: `arch-${id}`, subido_en: subido, creado_en: subido, ...extra });
}

function pendiente(
  id: string,
  tipo: FotosDePendiente["tipo"],
  creado: string,
  fotos: Adjunto[],
): FotosDePendiente {
  return { pendiente_id: id, tipo, estado: "resuelto", creado_en: creado, cerrado_en: null, fotos };
}

describe("placas: lesión y controles", () => {
  const lesion = foto("l1", "2026-12-12T23:10:00Z");
  const ctlViejo = foto("c1", "2026-12-14T09:00:00Z");
  const ctlNuevo = foto("c2", "2026-12-16T09:40:00Z");

  it("la lesión son las fotos de rx_lesion; los controles, cada rx_control con foto", () => {
    const p = placasDelPaciente([
      pendiente("pl", "rx_lesion", "2026-12-12T20:00:00Z", [lesion]),
      pendiente("pc2", "rx_control", "2026-12-15T00:00:00Z", [ctlNuevo]),
      pendiente("pc1", "rx_control", "2026-12-13T00:00:00Z", [ctlViejo]),
      pendiente("pc3", "rx_control", "2026-12-17T00:00:00Z", []),
      pendiente("ecg", "ecg", "2026-12-12T00:00:00Z", [foto("e", "2026-12-12T01:00:00Z")]),
    ]);
    expect(p.lesion?.pendienteId).toBe("pl");
    expect(p.controles.map((c) => c.pendienteId)).toEqual(["pc1", "pc2"]);
    expect(p.pendienteLesion).toBe("pl");
  });

  it("el resultado posquirúrgico se distingue del control; por omisión, el más reciente", () => {
    const p = placasDelPaciente([
      pendiente("pl", "rx_lesion", "2026-12-12T20:00:00Z", [
        foto("lap", "2026-12-12T21:00:00Z", { vista: "ap", momento: "lesion" }),
      ]),
      pendiente("res", "rx_control", "2026-12-13T00:00:00Z", [
        foto("r", "2026-12-13T09:00:00Z", { vista: "ap", momento: "resultado", cirugia_id: "cx" }),
      ]),
      pendiente("ctl", "rx_control", "2026-12-15T00:00:00Z", [
        foto("c", "2026-12-16T09:00:00Z", { vista: "ap", pendiente_tipo: "rx_control" }),
      ]),
    ]);
    expect(p.lesion?.momento).toBe("lesion");
    expect(p.controles.map((c) => [c.pendienteId, c.momento])).toEqual([
      ["res", "resultado"],
      ["ctl", "control"],
    ]);
    expect(controlElegido(p.controles, null)?.pendienteId).toBe("ctl");
  });

  it("por omisión, el control más reciente; si el elegido ya no existe, vuelve a ese", () => {
    const p = placasDelPaciente([
      pendiente("pc1", "rx_control", "2026-12-13T00:00:00Z", [ctlViejo]),
      pendiente("pc2", "rx_control", "2026-12-15T00:00:00Z", [ctlNuevo]),
    ]);
    expect(controlPorOmision(p.controles)).toBe(1);
    expect(controlElegido(p.controles, null)?.pendienteId).toBe("pc2");
    expect(controlElegido(p.controles, "pc1")?.pendienteId).toBe("pc1");
    expect(controlElegido(p.controles, "otro")?.pendienteId).toBe("pc2");
    expect(controlElegido([], null)).toBeNull();
  });

  it("lo anulado no cuenta; sin foto de la lesión, se sube en su pendiente más nuevo", () => {
    const p = placasDelPaciente([
      pendiente("viejo", "rx_lesion", "2026-12-01T00:00:00Z", []),
      pendiente("nuevo", "rx_lesion", "2026-12-10T00:00:00Z", [
        foto("x", "2026-12-10T01:00:00Z", { anulado_en: "2026-12-10T02:00:00Z" }),
      ]),
    ]);
    expect(p.lesion).toBeNull();
    expect(p.pendienteLesion).toBe("nuevo");
  });
});

describe("cómo se etiquetan y emparejan las fotos", () => {
  it("sin vista: «Foto 1 / Foto 2» por orden de subida, la N con la N", () => {
    const L = [foto("l2", "2026-12-12T02:00:00Z"), foto("l1", "2026-12-12T01:00:00Z")];
    const C = [foto("c1", "2026-12-15T01:00:00Z")];
    const o = opcionesDePlaca(L, C);
    expect(o.map((x) => x.etiqueta)).toEqual(["Foto 1", "Foto 2"]);
    expect(o[0].lesion?.id).toBe("l1");
    expect(o[1].lesion?.id).toBe("l2");
    // De un lado hay menos: se queda con la última.
    expect(o[1].control?.id).toBe("c1");
  });
  it("una sola foto se llama «Foto»; sin fotos, nada", () => {
    expect(opcionesDePlaca([foto("l", "2026-12-12T01:00:00Z")], []).map((x) => x.etiqueta)).toEqual(
      ["Foto"],
    );
    expect(opcionesDePlaca([], [])).toEqual([]);
  });
  it("con vista: AP con AP y lateral con lateral", () => {
    const L = [
      foto("lap", "2026-12-12T01:00:00Z", { vista: "ap" }),
      foto("llat", "2026-12-12T01:01:00Z", { vista: "lateral" }),
    ];
    const C = [
      foto("clat", "2026-12-15T01:00:00Z", { vista: "lateral" }),
      foto("cap", "2026-12-15T01:01:00Z", { vista: "ap" }),
    ];
    const o = opcionesDePlaca(L, C);
    expect(o.map((x) => [x.etiqueta, x.lesion?.id, x.control?.id])).toEqual([
      ["AP", "lap", "cap"],
      ["Lateral", "llat", "clat"],
    ]);
  });
  it("una sola proyección: es válida y se ofrece agregar la otra", () => {
    const L = [foto("lap", "2026-12-12T01:00:00Z", { vista: "ap" })];
    expect(opcionesDePlaca(L, []).map((x) => x.etiqueta)).toEqual(["AP"]);
    expect(proyeccionQueFalta(L)).toBe("lateral");
    expect(proyeccionQueFalta([foto("x", "2026-12-12T01:00:00Z", { vista: "lateral" })])).toBe(
      "ap",
    );
    expect(proyeccionQueFalta([foto("x", "2026-12-12T01:00:00Z")])).toBeNull();
  });
  it("la lesión solo con cortes de TAC: el corte va junto a la radiografía de control", () => {
    const L = [foto("tac", "2026-12-12T01:00:00Z", { modalidad: "tac" })];
    const C = [
      foto("clat", "2026-12-15T01:00:00Z", { vista: "lateral" }),
      foto("cap", "2026-12-15T01:01:00Z", { vista: "ap" }),
    ];
    expect(vistaDe(L[0])).toBe("corte");
    const o = opcionesDePlaca(L, C);
    expect(o.map((x) => [x.etiqueta, x.lesion?.id, x.control?.id])).toEqual([
      ["Corte", "tac", "cap"],
    ]);
  });
  it("fotos viejas sin vista junto a otras con vista: al final, como «Foto N»", () => {
    const L = [
      foto("vieja", "2026-12-11T01:00:00Z"),
      foto("lap", "2026-12-12T01:00:00Z", { vista: "ap" }),
    ];
    const o = opcionesDePlaca(L, []);
    expect(o.map((x) => [x.etiqueta, x.lesion?.id])).toEqual([
      ["AP", "lap"],
      ["Foto 1", "vieja"],
    ]);
  });
  it("sin lesión todavía, las vistas del control", () => {
    const C = [foto("cap", "2026-12-15T01:01:00Z", { vista: "ap" })];
    expect(opcionesDePlaca([], C)).toEqual([
      { clave: "ap", etiqueta: "AP", vista: "ap", lesion: null, control: C[0] },
    ]);
  });
});

describe("el hueco de la lesión", () => {
  it("ingresó sin estudio: lo dice con su motivo (también «Otro», escrito)", () => {
    expect(
      huecoDeLesion(
        [{ tipo: "rx_lesion", datos: { sin_estudio: { motivo: "tomando" } } }],
        [{ tipo: "rx_lesion", estado: "abierto", cierre_decision: null }],
      ),
    ).toEqual({ tipo: "sin_estudio", motivo: "El estudio se está tomando" });
    expect(
      huecoDeLesion(
        [{ tipo: "rx_lesion", datos: { sin_estudio: { motivo: "otro", texto: " Sin  placas " } } }],
        [],
      ),
    ).toEqual({ tipo: "sin_estudio", motivo: "Sin placas" });
  });
  it("«No aplica»: ninguna abierta y todas cerradas así; abierta sin motivo, lo de siempre", () => {
    expect(
      huecoDeLesion([], [{ tipo: "rx_lesion", estado: "cancelado", cierre_decision: "no_aplica" }]),
    ).toEqual({ tipo: "no_aplica" });
    expect(huecoDeLesion([{ tipo: "rx_lesion", datos: {} }], [])).toBeNull();
    expect(huecoDeLesion([], [])).toBeNull();
    expect(
      huecoDeLesion([], [{ tipo: "rx_lesion", estado: "resuelto", cierre_decision: "hecho" }]),
    ).toBeNull();
  });
});

it.each([
  ["TAC de tobillo", "tac"],
  ["Tomografía de cadera", "tac"],
  ["RMN de rodilla", "rm"],
  ["Resonancia de columna", "rm"],
  ["Rx de tobillo y TAC", "rx"],
  ["Radiografía de contacto", "rx"],
  ["Estudio de imagen", "rx"],
  [undefined, "rx"],
])("«%s» abre en %s", (nombre, tipo) => expect(tipoPedido(nombre)).toBe(tipo));

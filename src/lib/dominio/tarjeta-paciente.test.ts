import { describe, expect, it } from "vitest";
import type { Adjunto, FotosDePendiente } from "./censo";
import {
  columnasPara,
  controlElegido,
  controlPorOmision,
  listaDeNavegacion,
  opcionesDePlaca,
  placasDelPaciente,
  posicionEnLista,
  proyeccionQueFalta,
  repartirEnColumnas,
  vistaDe,
  type FotoDeEstudio,
} from "./tarjeta-paciente";

// Datos de prueba ficticios.
function foto(id: string, subido: string, extra: Partial<FotoDeEstudio> = {}): FotoDeEstudio {
  return {
    id,
    archivo_id: `arch-${id}`,
    estancia_id: "est-1",
    tipo: "estudio",
    modalidad: "rx",
    descripcion: null,
    titulo: null,
    fecha: null,
    paginas: 1,
    mime: "application/pdf",
    bytes: 1000,
    subido_en: subido,
    creado_en: subido,
    version: 1,
    creado_por: null,
    anulado_en: null,
    anulado_motivo: null,
    ...extra,
  };
}

function pendiente(
  id: string,
  tipo: FotosDePendiente["tipo"],
  creado: string,
  fotos: Adjunto[],
): FotosDePendiente {
  return { pendiente_id: id, tipo, estado: "resuelto", creado_en: creado, cerrado_en: null, fotos };
}

describe("lista para pasar de paciente", () => {
  it("respeta el orden de la pantalla y quita repetidos", () => {
    expect(listaDeNavegacion(["c", "a", "c", "b"], "a")).toEqual(["c", "a", "b"]);
  });
  it("el abierto que ya no está en la lista va al principio", () => {
    expect(listaDeNavegacion(["a", "b"], "z")).toEqual(["z", "a", "b"]);
  });
  it("posición y vecinos, sin dar la vuelta", () => {
    expect(posicionEnLista(["a", "b", "c"], "b")).toEqual({
      indice: 1,
      total: 3,
      anterior: "a",
      siguiente: "c",
    });
    expect(posicionEnLista(["a", "b", "c"], "a").anterior).toBeNull();
    expect(posicionEnLista(["a", "b", "c"], "c").siguiente).toBeNull();
    expect(posicionEnLista(["a"], "a")).toMatchObject({ anterior: null, siguiente: null });
  });
});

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

describe("retícula pareja", () => {
  it("columnas según el ancho", () => {
    expect(columnasPara(1000)).toBe(3);
    expect(columnasPara(700)).toBe(2);
    expect(columnasPara(390)).toBe(1);
  });
  it("cada bloque, en orden, a la columna más baja", () => {
    const { lugares, alto } = repartirEnColumnas([100, 50, 60, 30], 2, 10);
    expect(lugares).toEqual([
      { columna: 0, arriba: 0 },
      { columna: 1, arriba: 0 },
      { columna: 1, arriba: 60 },
      { columna: 0, arriba: 110 },
    ]);
    expect(alto).toBe(140);
  });
  it("una columna: uno debajo de otro", () => {
    const { lugares, alto } = repartirEnColumnas([10, 0, 20], 1, 12);
    expect(lugares.map((l) => l.arriba)).toEqual([0, 22, 34]);
    expect(alto).toBe(54);
  });
});

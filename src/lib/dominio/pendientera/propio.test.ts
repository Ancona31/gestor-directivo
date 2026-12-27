import { describe, expect, it } from "vitest";
import {
  actosPropios,
  loHizoQuienMira,
  loQueConsta,
  soloSeConfirmo,
  type EstaPantalla,
} from "./propio";
import type { AplazamientoModo, EstadoModo, TomaModo } from "./tipos";

const YO = { id: "yo", nombre: "Yo", grado: "R1" };
const OTRO = { id: "otro", nombre: "Otro", grado: "R1" };
const toma = (p: string, x: Partial<TomaModo> = {}) =>
  ({
    pendienteId: p,
    persona: YO,
    tanda: "t",
    tomadaEn: "10:00",
    soltadaEn: null,
    soltadaMotivo: null,
    ...x,
  }) as TomaModo;
const estado = (tomas: TomaModo[], aplazamientos: Partial<AplazamientoModo>[] = []) =>
  ({ yo: "yo", tomas, aplazamientos }) as EstadoModo;

/** Sin nada tocado aquí, salvo lo que se diga. */
const pantalla = (x: Partial<EstaPantalla> = {}): EstaPantalla => ({
  oculto: () => false,
  saltados: new Set(),
  tandas: new Set(),
  intentos: new Map(),
  guardados: () => 0,
  ...x,
});
/** Se tocó aquí con eso a la vista y, si `guardado`, se guardó desde aquí. */
const tocado = (e: EstadoModo, guardado = true) =>
  pantalla({
    intentos: new Map([["1", { previos: loQueConsta("1", e).map((c) => c.acto), guardados: 2 }]]),
    guardados: () => (guardado ? 3 : 2),
  });
const cambio = (antes: EstadoModo, ahora: EstadoModo, aqui = pantalla(), aquiAntes = aqui) =>
  loHizoQuienMira({ "1": actosPropios("1", antes, aquiAntes) }, () =>
    actosPropios("1", ahora, aqui),
  );
const aplazado = (en: string, persona = YO) => ({ pendienteId: "1", persona, en });
const POR_MI = ["paso", "mas_tarde", "no_se_pudo"];

describe("propio es lo que se tocó en esta pantalla", () => {
  const nada = estado([]);
  const llevo = estado([toma("1")]);
  const suelta = (soltadaMotivo: string | null) =>
    estado([toma("1", { soltadaEn: "11:00", soltadaMotivo })]);

  it("lo que hizo la misma persona en otro aparato no es propio", () => {
    expect(cambio(nada, llevo)).toBe(false);
    for (const m of ["hecho", ...POR_MI]) expect(cambio(llevo, suelta(m))).toBe(false);
    expect(cambio(nada, estado([], [aplazado("11:00")]))).toBe(false);
  });
  it("tampoco si aquí se abrió la hoja y se canceló, o no se guardó", () => {
    for (const m of ["hecho", ...POR_MI])
      expect(cambio(llevo, suelta(m), tocado(llevo, false))).toBe(false);
    expect(cambio(nada, estado([], [aplazado("11:00")]), tocado(nada, false))).toBe(false);
  });
  it("tomarlo, hacerlo, imprimirlo o dejarlo para más tarde aquí sí", () => {
    expect(cambio(nada, llevo, pantalla({ tandas: new Set(["t"]) }))).toBe(true);
    expect(cambio(nada, llevo, tocado(nada))).toBe(true);
    for (const m of POR_MI) expect(cambio(llevo, suelta(m), tocado(llevo))).toBe(true);
    expect(cambio(nada, estado([], [aplazado("11:00")]), tocado(nada))).toBe(true);
    expect(cambio(llevo, llevo, pantalla({ oculto: () => true }), pantalla())).toBe(true);
    expect(cambio(nada, nada, pantalla({ saltados: new Set(["1"]) }), pantalla())).toBe(true);
  });
  it("tocar y guardar sin que conste todavía, no; ni lo de otra persona o lo que venció", () => {
    expect(cambio(llevo, llevo, tocado(llevo))).toBe(false);
    for (const m of ["otro_lo_hizo", "caduca", null])
      expect(cambio(llevo, suelta(m), tocado(llevo))).toBe(false);
    expect(cambio(nada, estado([toma("1", { persona: OTRO })]), tocado(nada))).toBe(false);
    expect(cambio(nada, estado([], [aplazado("11:00", OTRO)]), tocado(nada))).toBe(false);
  });
  it("lo que constaba al tocar no cuenta, y lo que hizo después el otro aparato tampoco", () => {
    const uno = estado([], [aplazado("09:00")]);
    const aqui = tocado(uno);
    const dos = estado([], [aplazado("11:00"), aplazado("09:00")]);
    expect(cambio(uno, uno, aqui)).toBe(false);
    expect(cambio(uno, dos, aqui)).toBe(true);
    expect(
      cambio(dos, estado([], [aplazado("12:00"), aplazado("11:00"), aplazado("09:00")]), aqui),
    ).toBe(false);
  });
  it("de una tanda, todos; de nada, no", () => {
    expect(loHizoQuienMira({ "1": [], "2": [] }, (id) => (id === "1" ? ["hecho"] : []))).toBe(
      false,
    );
    expect(loHizoQuienMira({}, () => ["hecho"])).toBe(false);
  });
});

describe("soloSeConfirmo", () => {
  const mio = (id: string) => id === "1";
  const antes = { "": "resto", "1": "abierto", "2": "abierto" };
  it("la base confirma lo que se completó aquí: cambia o ya no viene", () => {
    expect(soloSeConfirmo(antes, { ...antes, "1": "resuelto" }, mio)).toBe(true);
    expect(soloSeConfirmo(antes, { "": "resto", "2": "abierto" }, mio)).toBe(true);
  });
  it("con algo ajeno a la vez, no", () => {
    expect(soloSeConfirmo(antes, { ...antes, "1": "resuelto", "2": "otro" }, mio)).toBe(false);
    expect(soloSeConfirmo(antes, { ...antes, "1": "resuelto", "": "cama" }, mio)).toBe(false);
    expect(soloSeConfirmo(antes, { ...antes, "1": "resuelto", "3": "abierto" }, mio)).toBe(false);
  });
  it("uno que no estaba o nada distinto, no", () => {
    expect(soloSeConfirmo({}, { "1": "abierto" }, mio)).toBe(false);
    expect(soloSeConfirmo(antes, antes, mio)).toBe(false);
  });
});

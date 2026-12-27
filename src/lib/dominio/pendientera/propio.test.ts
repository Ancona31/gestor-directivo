import { describe, expect, it } from "vitest";
import { actosPropios, loHizoQuienMira } from "./propio";
import type { AplazamientoModo, EstadoModo, TomaModo } from "./tipos";

const YO = { id: "yo", nombre: "Yo", grado: "R1" };
const OTRO = { id: "otro", nombre: "Otro", grado: "R1" };
const toma = (p: string, x: Partial<TomaModo> = {}) =>
  ({
    pendienteId: p,
    persona: YO,
    tomadaEn: "10:00",
    soltadaEn: null,
    soltadaMotivo: null,
    ...x,
  }) as TomaModo;
const estado = (tomas: TomaModo[], aplazamientos: Partial<AplazamientoModo>[] = []) =>
  ({ yo: "yo", tomas, aplazamientos }) as EstadoModo;
const actos = (e: EstadoModo, oculto = false, saltados: string[] = []) =>
  actosPropios("1", e, () => oculto, new Set(saltados));
const cambio = (antes: EstadoModo, ahora: EstadoModo, oculto = false) =>
  loHizoQuienMira({ "1": actos(antes) }, () => actos(ahora, oculto));

describe("lo propio sale de lo que consta, no de lo que se tocó", () => {
  const llevo = estado([toma("1")]);
  it("tocar sin guardar no lo hace propio", () => {
    expect(cambio(llevo, llevo)).toBe(false);
    expect(cambio(estado([]), estado([]))).toBe(false);
  });
  it("lo que cerró otra persona, lo que venció y lo que tomó otro no son propios", () => {
    for (const soltadaMotivo of ["otro_lo_hizo", "caduca", null])
      expect(cambio(llevo, estado([toma("1", { soltadaEn: "11:00", soltadaMotivo })]))).toBe(false);
    expect(cambio(estado([]), estado([toma("1", { persona: OTRO })]))).toBe(false);
    expect(cambio(estado([]), estado([], [{ pendienteId: "1", persona: OTRO, en: "11:00" }]))).toBe(
      false,
    );
  });
  it("tomarlo, hacerlo, imprimirlo o dejarlo para más tarde sí", () => {
    expect(cambio(estado([]), llevo)).toBe(true);
    for (const soltadaMotivo of ["hecho", "paso", "mas_tarde", "no_se_pudo"])
      expect(cambio(llevo, estado([toma("1", { soltadaEn: "11:00", soltadaMotivo })]))).toBe(true);
    expect(cambio(estado([]), estado([], [{ pendienteId: "1", persona: YO, en: "11:00" }]))).toBe(
      true,
    );
    expect(cambio(llevo, llevo, true)).toBe(true);
  });
  it("lo que ya había hecho cuando se vio no cuenta otra vez", () => {
    const antes = estado([], [{ pendienteId: "1", persona: YO, en: "09:00" }]);
    expect(cambio(antes, antes)).toBe(false);
  });
  it("de una tanda, todos; de nada, no", () => {
    expect(loHizoQuienMira({ "1": [], "2": [] }, (id) => (id === "1" ? ["hecho"] : []))).toBe(
      false,
    );
    expect(loHizoQuienMira({}, () => ["hecho"])).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { firmaDe, loQueCambio, type Vigente } from "./vigente";

const base: Vigente = {
  cama: { cama: "301", ajena: false },
  estado: { estado: "en_evolucion", motivo: null },
  grave: { grave: false, motivo: null },
  pendientes: ["a"],
};
const TODOS = ["cama", "estado", "grave", "pendientes"] as const;

describe("lo que cambió desde que se abrió el embudo", () => {
  it("nada, o sin saber cómo está: no avisa", () => {
    expect(loQueCambio(base, structuredClone(base), TODOS)).toEqual([]);
    expect(loQueCambio(null, base, TODOS)).toEqual([]);
    expect(loQueCambio(base, null, TODOS)).toEqual([]);
  });
  it("dice lo de ahora, nunca lo de antes", () => {
    const r = loQueCambio(
      base,
      {
        cama: { cama: "377", ajena: false },
        estado: { estado: "alta_demorada", motivo: "Sin familiar" },
        grave: { grave: true, motivo: "Sepsis" },
        pendientes: ["a", "b"],
      },
      TODOS,
    );
    expect(r.map((x) => [x.titulo, x.ahora])).toEqual([
      ["Ya lo cambiaron de cama", "Ahora: 377"],
      ["Ya cambió su estado", "Ahora: Alta demorada · Sin familiar"],
      ["Ya cambiaron si está grave", "Ahora: Grave: Sepsis"],
      ["Cambiaron sus pendientes", "Ahora: 2 abiertos"],
    ]);
    expect(JSON.stringify(r)).not.toContain("301");
  });
  it("los mismos pendientes en otro orden no son un cambio", () => {
    const dos = { ...base, pendientes: ["a", "b"] };
    const reacomodados = { ...base, pendientes: ["b", "a"] };
    expect(loQueCambio(dos, reacomodados, ["pendientes"])).toEqual([]);
    expect(firmaDe(dos, "pendientes")).toBe(firmaDe(reacomodados, "pendientes"));
    expect(loQueCambio(dos, { ...base, pendientes: ["a", "c"] }, ["pendientes"])).toHaveLength(1);
  });
  it("solo de lo que le importa a ese embudo", () => {
    expect(loQueCambio(base, { ...base, pendientes: [] }, ["cama"])).toEqual([]);
    expect(loQueCambio(base, { ...base, pendientes: [] }, ["pendientes"])[0].ahora).toBe(
      "Ahora: ninguno abierto",
    );
  });
});

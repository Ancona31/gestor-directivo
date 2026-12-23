import { describe, expect, it } from "vitest";
import {
  altoDeMinutos,
  columnaVisible,
  destinoDeEspacios,
  duracionCal,
  lugaresDeTurno,
  tramosDeTurno,
} from "./logica";

const turno = (espacios: object[], x: object = {}) => ({
  abierto: true,
  turnoCompleto: false,
  quedanMin: 120,
  espacios: espacios.map((e, i) => ({ espacio: i + 1, ...e })),
  ...x,
});
const c = { cirugia: {} };
const l = { cirugia: null };

describe("calendario de teléfono", () => {
  it("lo libre seguido es un solo «+»; lo ocupado lo parte", () => {
    const forma = (t: ReturnType<typeof turno>) =>
      tramosDeTurno(t).map((x) => (x.tipo === "libre" ? x.espacios.length : "x"));
    expect(forma(turno([l, l]))).toEqual([2]);
    expect(forma(turno([c, l]))).toEqual(["x", 1]);
    expect(forma(turno([l, c, l]))).toEqual([1, "x", 1]);
  });

  it("lleno o sin minutos no ofrece lugar", () => {
    expect(lugaresDeTurno(turno([c, l], { turnoCompleto: true }))).toBe(0);
    expect(lugaresDeTurno(turno([c, l], { quedanMin: 0 }))).toBe(0);
    expect(tramosDeTurno(turno([c, l], { quedanMin: 0 }))).toHaveLength(1);
    expect(lugaresDeTurno(turno([l, l], { abierto: false }))).toBe(0);
    expect(lugaresDeTurno(turno([l]), true)).toBe(0);
    expect(lugaresDeTurno(turno([c, l]))).toBe(1);
  });

  it("se suelta en el primer espacio que la recibe; si ninguno, dice por qué", () => {
    const d = new Map([
      ["a", { ok: false as const, motivo: "No cabe" }],
      ["b", { ok: true as const }],
    ]);
    expect(destinoDeEspacios(d, ["a", "b"])).toEqual({ clave: "b", ok: true, motivo: "" });
    expect(destinoDeEspacios(d, ["a"])).toEqual({ clave: "a", ok: false, motivo: "No cabe" });
    expect(destinoDeEspacios(d, ["z"])).toBeNull();
  });

  it("alto por duración, columna a la vista y textos", () => {
    expect(altoDeMinutos(330)).toBeGreaterThan(altoDeMinutos(120));
    expect(altoDeMinutos(15)).toBe(58);
    expect(columnaVisible(500, 240, 7)).toBe(2);
    expect(columnaVisible(5000, 240, 7)).toBe(6);
    expect(columnaVisible(10, 0, 7)).toBe(0);
    expect([60, 150, 45, 65].map(duracionCal)).toEqual(["1 h", "2 h 30", "45 min", "1 h 05"]);
  });
});

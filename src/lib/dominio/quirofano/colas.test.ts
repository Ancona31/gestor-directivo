import { describe, expect, it } from "vitest";
import {
  aplicarAcomodo,
  esperaDiasHabiles,
  filtrarIncapacidad,
  ordenarExterna,
  ordenarPiso,
  reacomodar,
  tramoEstancia,
  type EnColaExterna,
  type EnColaPiso,
} from "./colas";
import { festivosEntre } from "./festivos";

const ids = (l: { id: string }[]) => l.map((x) => x.id);

describe("cola de piso", () => {
  const L: EnColaPiso[] = [
    { id: "joven-9d", diasEstancia: 9, edad: 40 },
    { id: "cadera-22h", diasEstancia: 1, edad: 81, relojCaderaHoras: 22 },
    { id: "mayor-4d", diasEstancia: 4, edad: 72 },
    { id: "cadera-41h", diasEstancia: 2, edad: 77, relojCaderaHoras: 41 },
    { id: "joven-4d", diasEstancia: 4, edad: 39 },
    { id: "nino-4d", diasEstancia: 4, edad: 9 },
  ];
  it("sugerido: cadera con reloj → estancia → niños y mayores", () => {
    expect(ids(ordenarPiso(L, { modo: "sugerido" }))).toEqual([
      "cadera-41h",
      "cadera-22h",
      "joven-9d",
      "mayor-4d",
      "nino-4d",
      "joven-4d",
    ]);
  });
  it("por estancia en los dos sentidos", () => {
    expect(ids(ordenarPiso(L, { modo: "estancia", sentido: 1 }))[0]).toBe("joven-9d");
    expect(ids(ordenarPiso(L, { modo: "estancia", sentido: -1 })).slice(0, 2)).toEqual([
      "cadera-22h",
      "cadera-41h",
    ]);
  });
  it("no cambia la lista original", () => {
    const copia = [...L];
    ordenarPiso(L, { modo: "sugerido" });
    expect(L).toEqual(copia);
  });
  it("tramos de estancia", () => {
    expect(tramoEstancia(8)).toBe("mas_de_7");
    expect(tramoEstancia(7)).toBe("4_a_7");
    expect(tramoEstancia(4)).toBe("4_a_7");
    expect(tramoEstancia(3)).toBe("1_a_3");
  });
});

describe("cola de consulta externa", () => {
  const hoy = "2026-12-10";
  const ctx = { hoy, festivos: festivosEntre("2026-01-01", "2027-12-31") };
  const L: EnColaExterna[] = [
    { id: "sin", incapacidad: null, prioritaria: true, enviadaEl: "2026-11-01" },
    {
      id: "eg-reciente",
      incapacidad: { tipo: "EG", inicio: "2026-11-28" },
      prioritaria: false,
      enviadaEl: "2026-12-07",
    },
    {
      id: "rt-prior",
      incapacidad: { tipo: "RT", inicio: "2026-10-30" },
      prioritaria: true,
      enviadaEl: "2026-11-12",
    },
    {
      id: "eg-prol",
      incapacidad: { tipo: "EG", inicio: "2026-08-20" },
      prioritaria: false,
      enviadaEl: "2026-11-23",
    },
    {
      id: "rt-no-prior",
      incapacidad: { tipo: "RT", inicio: "2026-10-08" },
      prioritaria: false,
      enviadaEl: "2026-12-01",
    },
    {
      id: "eg-prior",
      incapacidad: { tipo: "EG", inicio: "2026-11-05" },
      prioritaria: true,
      enviadaEl: "2026-12-03",
    },
  ];
  it("sugerido: RT y prolongadas → EG → sin incapacidad; prioritarios y espera dentro", () => {
    expect(ids(ordenarExterna(L, { modo: "sugerido" }, ctx))).toEqual([
      "rt-prior",
      "eg-prol",
      "rt-no-prior",
      "eg-prior",
      "eg-reciente",
      "sin",
    ]);
  });
  it("por días de incapacidad: sin incapacidad siempre al final", () => {
    const mas = ids(ordenarExterna(L, { modo: "incapacidad", sentido: 1 }, ctx));
    expect(mas[0]).toBe("eg-prol");
    expect(mas.at(-1)).toBe("sin");
    const menos = ids(ordenarExterna(L, { modo: "incapacidad", sentido: -1 }, ctx));
    expect(menos[0]).toBe("eg-reciente");
    expect(menos.at(-1)).toBe("sin");
  });
  it("por tiempo esperando fecha (días hábiles)", () => {
    expect(esperaDiasHabiles(L[0], ctx)).toBe(28); // sin el 16 de noviembre
    expect(esperaDiasHabiles(L[1], ctx)).toBe(3);
    expect(ids(ordenarExterna(L, { modo: "espera", sentido: 1 }, ctx))[0]).toBe("sin");
    expect(ids(ordenarExterna(L, { modo: "espera", sentido: -1 }, ctx))[0]).toBe("eg-reciente");
  });
  it("filtros RT y EG: ninguno marcado = todos", () => {
    expect(filtrarIncapacidad(L, { RT: false, EG: false })).toHaveLength(6);
    expect(ids(filtrarIncapacidad(L, { RT: true, EG: false }))).toEqual([
      "rt-prior",
      "rt-no-prior",
    ]);
    expect(filtrarIncapacidad(L, { RT: false, EG: true })).toHaveLength(3);
    expect(filtrarIncapacidad(L, { RT: true, EG: true })).toHaveLength(5);
  });
});

describe("acomodo a mano", () => {
  const L = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }];
  it("respeta el acomodo y pone a los nuevos al final", () => {
    expect(ids(aplicarAcomodo(L, ["c", "a", "zz"]))).toEqual(["c", "a", "b", "d"]);
  });
  it("mover antes o después de otro", () => {
    expect(reacomodar(["a", "b", "c", "d"], "d", "b")).toEqual(["a", "d", "b", "c"]);
    expect(reacomodar(["a", "b", "c", "d"], "a", "c", true)).toEqual(["b", "c", "a", "d"]);
    expect(reacomodar(["a", "b"], "a", "a")).toEqual(["a", "b"]);
    expect(reacomodar(["a", "b"], "a", "x")).toEqual(["a", "b"]);
  });
});

import { describe, expect, it } from "vitest";
import {
  cambiosDePase,
  firmasDePendientes,
  alDia,
  conElQueSeVe,
  indiceTrasCambio,
  SIN_CAMBIOS,
} from "./en-vivo";

const pac = (estancia: string, pendientes: { id: string; estado?: string }[]) => ({
  estancia_id: estancia,
  pendientes,
  pendientesTexto: pendientes.map((x) => `texto ${x.id}`),
});

describe("pase en vivo: qué resaltar", () => {
  const antes = firmasDePendientes([
    pac("A", [{ id: "a1" }, { id: "a2" }]),
    pac("B", [{ id: "b1" }]),
  ]);

  it("resalta lo nuevo y lo distinto, solo en los pacientes que cambió otra persona", () => {
    const despues = firmasDePendientes([
      pac("A", [{ id: "a1", estado: "recabar" }, { id: "a3" }]),
      pac("B", [{ id: "b1", estado: "recabar" }]),
    ]);
    const c = cambiosDePase(antes, despues, new Set(["A"]));
    expect([...c.renglones].sort()).toEqual(["a1", "a3"]);
    expect([...c.estancias]).toEqual(["A"]);
  });

  it("lo que otro cerró cuenta como cambio del paciente aunque no quede renglón", () => {
    const despues = firmasDePendientes([pac("A", [{ id: "a1" }]), pac("B", [{ id: "b1" }])]);
    const c = cambiosDePase(antes, despues, new Map([["A", 1]]));
    expect(c.renglones.size).toBe(0);
    expect([...c.estancias]).toEqual(["A"]);
  });

  it("sin cambios ajenos no resalta nada", () => {
    const despues = firmasDePendientes([pac("A", [{ id: "a9" }])]);
    expect(cambiosDePase(antes, despues, new Set())).toBe(SIN_CAMBIOS);
    expect(cambiosDePase(antes, antes, new Set(["A"]))).toBe(SIN_CAMBIOS);
    expect(
      cambiosDePase(
        antes,
        firmasDePendientes([pac("A", [{ id: "a1" }, { id: "a2" }]), pac("B", [{ id: "b1" }])]),
        new Set(["A"]),
      ),
    ).toBe(SIN_CAMBIOS);
  });
});

describe("pase en vivo: no mover a nadie de paciente", () => {
  it("sigue en el mismo paciente aunque entren o salgan otros", () => {
    expect(indiceTrasCambio(["a", "b", "c"], ["x", "a", "b", "c"], 1)).toBe(2);
    expect(indiceTrasCambio(["a", "b", "c"], ["b", "c"], 2)).toBe(1);
  });
  it("si su paciente salió, se queda en el mismo lugar", () => {
    expect(indiceTrasCambio(["a", "b", "c"], ["a", "c"], 1)).toBe(1);
    expect(indiceTrasCambio(["a", "b", "c"], ["a", "b"], 2)).toBe(2);
    expect(indiceTrasCambio(["a"], [], 0)).toBe(0);
  });
  it("la tarjeta del final sigue siendo el final", () => {
    expect(indiceTrasCambio(["a", "b"], ["a", "b", "c"], 2)).toBe(3);
  });
});

describe("conElQueSeVe: la pantalla no cambia sola de paciente", () => {
  const de = (ids: string) => [...ids].map((estancia_id) => ({ estancia_id }));
  const ids = (l: readonly { estancia_id: string }[]) => l.map((p) => p.estancia_id).join("");
  it.each([
    ["egresa quien se ve", "abcde", "abde", "c", "abcde"],
    ["egresa el último", "abc", "ab", "c", "abc"],
    ["egresa el primero", "abc", "bc", "a", "abc"],
    ["egresa el único", "a", "", "a", "a"],
    ["egresa junto con el de antes", "abcde", "ade", "c", "acde"],
    ["egresa y otros cambian de cama", "abcde", "eadb", "c", "eadbc"],
    ["egresa e ingresa otro", "abc", "abx", "c", "abcx"],
    ["egresa otro", "abcde", "acde", "c", "acde"],
    ["cambia de cama quien se ve", "abcde", "cabde", "c", "cabde"],
    ["en «Fin» no hay a quién conservar", "abc", "ab", null, "ab"],
  ])("%s", (_, antes, despues, seVe, queda) => {
    expect(ids(conElQueSeVe(de(antes), de(despues), seVe))).toBe(queda);
  });
  it("sin nadie que conservar, es la misma lista", () => {
    const despues = de("ab");
    expect(conElQueSeVe(de("abc"), despues, "a")).toBe(despues);
  });
});

describe("alDia", () => {
  it("cada quien como viene en la lectura; quien ya no viene, como estaba", () => {
    const [a, b, a2] = [1, 2, 3].map((n) => ({ estancia_id: n === 2 ? "b" : "a", n }));
    expect(alDia([a, b], [a2])).toEqual([a2, b]);
    const igual = [a, b];
    expect(alDia(igual, [a])).toBe(igual);
  });
});

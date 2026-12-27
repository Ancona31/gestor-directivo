import { describe, expect, it } from "vitest";
import { cirujanosDelDia, conCirujanoDeLaLista } from "./cirujanos";

describe("a quién se ofrece como cirujano", () => {
  const base = { id: "b", nombre: "Base Ficticia" };
  const fuera = {
    id: "f",
    nombre: "Fuera Ficticio",
    suple: [
      { desde: "2027-01-04", hasta: "2027-01-08" },
      { desde: "2027-02-01", hasta: "2027-02-01" },
    ],
  };
  const el = (dia: string, actual?: string) =>
    cirujanosDelDia([base, fuera], dia, actual).map((c) => c.id);

  it("el suplente de fuera, solo los días que suple; los del servicio, siempre", () => {
    expect(el("2027-01-03")).toEqual(["b"]);
    expect(el("2027-01-04")).toEqual(["b", "f"]);
    expect(el("2027-01-08")).toEqual(["b", "f"]);
    expect(el("2027-01-09")).toEqual(["b"]);
    expect(el("2027-02-01")).toEqual(["b", "f"]);
  });

  it("sin ausencias que suplir, ningún día; el que ya la tiene sigue en la lista", () => {
    expect(cirujanosDelDia([{ ...fuera, suple: [] }], "2027-01-04")).toEqual([]);
    expect(el("2027-01-09", "f")).toEqual(["b", "f"]);
  });

  it("al cambiar de día, quien ya no se ofrece deja de estar elegido", () => {
    const f = { cirujanoId: "f", notas: "x" };
    expect(conCirujanoDeLaLista(f, [base, fuera])).toBe(f);
    expect(conCirujanoDeLaLista(f, [base])).toEqual({ cirujanoId: null, notas: "x" });
  });
});

import { describe, expect, it } from "vitest";
import { conLoMio } from "./lista-a-medias";

describe("poner lo mío en una lista que ya cambió", () => {
  it("si nadie la cambió, queda como la dejé", () => {
    expect(conLoMio(["a", "b"], ["b", "c"], ["a", "b"])).toEqual(["b", "c"]);
  });
  it("otra persona regresó el que quité y agregó otro: se quita el mío y el suyo se queda", () => {
    expect(conLoMio(["a", "b"], ["b"], ["a", "b", "x"])).toEqual(["b", "x"]);
  });
  it("otra persona quitó el que puse y uno que ya estaba: vuelve solo el mío", () => {
    expect(conLoMio(["a", "b"], ["a", "b", "c"], ["b"])).toEqual(["b", "c"]);
  });
  it("por su identidad, no por su forma", () => {
    const de = (d: number, servicio?: string) => ({ dia: d, servicio });
    const id = (x: { dia: number }) => String(x.dia);
    expect(conLoMio([de(1), de(2)], [de(2)], [de(1, "cg"), de(2, "cg")], id)).toEqual([
      de(2, "cg"),
    ]);
  });
});

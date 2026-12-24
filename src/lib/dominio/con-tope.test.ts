import { describe, expect, it } from "vitest";
import { conTope } from "./con-tope";

describe("conTope", () => {
  it("nunca pasa del tope y devuelve en el orden de entrada, no en el de llegada", async () => {
    let aLaVez = 0;
    let maximo = 0;
    const r = await conTope([30, 5, 20, 1, 10], 3, async (ms) => {
      maximo = Math.max(maximo, ++aLaVez);
      await new Promise((ok) => setTimeout(ok, ms));
      aLaVez--;
      return ms * 2;
    });
    expect(r).toEqual([60, 10, 40, 2, 20]);
    expect(maximo).toBe(3);
  });

  it("sin elementos no corre nada", async () => {
    expect(await conTope([], 3, async () => 1)).toEqual([]);
  });
});

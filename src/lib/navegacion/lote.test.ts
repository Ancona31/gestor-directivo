import { describe, expect, it, vi } from "vitest";
import { crearLote } from "./lote";

describe("crearLote", () => {
  const eco = () =>
    vi.fn(async (ids: string[]) =>
      Object.fromEntries(ids.filter((x) => x !== "ajeno").map((x) => [x, `v-${x}`])),
    );

  it("lo pedido a la vez sale en una petición y cada quien recibe lo suyo", async () => {
    const pedir = eco();
    const lote = crearLote(pedir, { esperaMs: 1 });
    expect(await Promise.all(["a", "b", "a", "ajeno"].map(lote))).toEqual([
      "v-a",
      "v-b",
      "v-a",
      undefined,
    ]);
    expect(pedir.mock.calls).toEqual([[["a", "b", "ajeno"]]]);
    // Pedir otra vez es otro viaje (otra lectura en la bitácora).
    await lote("a");
    expect(pedir).toHaveBeenCalledTimes(2);
  });

  it("no pasa del tope por viaje", async () => {
    const pedir = eco();
    const lote = crearLote(pedir, { esperaMs: 1, tope: 2 });
    expect(await Promise.all(["a", "b", "c"].map(lote))).toEqual(["v-a", "v-b", "v-c"]);
    expect(pedir.mock.calls.map(([ids]) => ids)).toEqual([["a", "b"], ["c"]]);
  });

  it("si falla, el siguiente intento va en otro viaje", async () => {
    const pedir = eco();
    pedir.mockRejectedValueOnce(new Error("sin red"));
    const lote = crearLote(pedir, { esperaMs: 1 });
    await expect(lote("a")).rejects.toThrow("sin red");
    expect(await lote("a")).toBe("v-a");
  });
});

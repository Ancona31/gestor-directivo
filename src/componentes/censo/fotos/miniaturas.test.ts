import { describe, expect, it, vi } from "vitest";
import { crearMiniaturas } from "./miniaturas";

describe("las miniaturas de lo que se está viendo", () => {
  it("lo que llegó con la lista no se vuelve a pedir; lo demás, una vez", async () => {
    const pedir = vi.fn(async (id: string) => (id === "sin" ? null : `mini-${id}`));
    const caja = crearMiniaturas(pedir);
    caja.sembrar({ a: "mini-a", vieja: null });
    expect(await Promise.all(["a", "vieja", "b", "b", "sin"].map(caja.ver))).toEqual([
      "mini-a",
      null,
      "mini-b",
      "mini-b",
      null,
    ]);
    expect(pedir.mock.calls).toEqual([["b"], ["sin"]]);
    caja.soltar();
    await caja.ver("a");
    expect(pedir).toHaveBeenCalledTimes(3);
  });

  it("si falla, se puede volver a pedir", async () => {
    const pedir = vi.fn(async () => "mini");
    pedir.mockRejectedValueOnce(new Error("sin red"));
    const caja = crearMiniaturas(pedir);
    await expect(caja.ver("a")).rejects.toThrow("sin red");
    expect(await caja.ver("a")).toBe("mini");
  });
});

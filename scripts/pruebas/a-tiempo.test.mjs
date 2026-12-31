import { describe, expect, it, vi } from "vitest";
import { exigirATiempo, repetirSiCaeFuera } from "../../e2e/apoyo/a-tiempo.ts";

/** Cada vuelta, el toque pedido a los 500 ms cae al siguiente de `caen`; luego se juzga con `juicio`. */
function medicion(caen, juicio = () => {}) {
  const medir = vi.fn(async () => {
    exigirATiempo(500, caen[medir.mock.calls.length - 1]);
    juicio();
  });
  return medir;
}

describe("la medición de un toque", () => {
  it("si cae a tiempo, se mide una vez", async () => {
    const [medir, alRepetir] = [medicion([530]), vi.fn(async () => {})];
    await repetirSiCaeFuera(medir, alRepetir);
    expect(medir).toHaveBeenCalledTimes(1);
    expect(alRepetir).not.toHaveBeenCalled();
  });

  it("si cae fuera, se limpia y se mide otra vez, y lo que cuenta es la buena", async () => {
    const juicio = vi.fn();
    const [medir, alRepetir] = [medicion([597, 595, 540], juicio), vi.fn(async () => {})];
    await repetirSiCaeFuera(medir, alRepetir);
    expect(medir).toHaveBeenCalledTimes(3);
    expect(juicio).toHaveBeenCalledTimes(1);
    expect(alRepetir.mock.calls.map(([x]) => x)).toEqual([
      expect.stringContaining("cayó a los 597"),
      expect.stringContaining("cayó a los 595"),
    ]);
  });

  it("a la tercera fuera falla como no válida, no como falla de la app", async () => {
    const medir = medicion([598, 601, 595, 520]);
    await expect(repetirSiCaeFuera(medir, async () => {})).rejects.toThrow("Medición no válida");
    expect(medir).toHaveBeenCalledTimes(3);
  });

  it("una falla de la app no se repite: sale a la primera", async () => {
    const medir = medicion([530, 530], () => {
      throw new Error("abrió a otro");
    });
    await expect(repetirSiCaeFuera(medir, async () => {})).rejects.toThrow("abrió a otro");
    expect(medir).toHaveBeenCalledTimes(1);
  });

  it("lo propio tiene su límite, y lo que se pide después de 600 no se juzga por tarde", () => {
    expect(() => exigirATiempo(200, 296, 295)).toThrow("Medición no válida");
    expect(() => exigirATiempo(200, 294, 295)).not.toThrow();
    expect(() => exigirATiempo(1_000, 1_300)).not.toThrow();
  });
});

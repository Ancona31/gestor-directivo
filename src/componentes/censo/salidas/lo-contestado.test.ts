import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ValoracionVista } from "@/lib/dominio/censo";
import { memoriaDeLoContestado } from "./lo-contestado";
import { CAMBIO_AL_ELEGIR, SIN_LEER } from "./vigente";

const noApto: ValoracionVista = { id: "n", resultado: "no_apto", nota: "Tos" };

describe("la última respuesta de una valoración", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("si nadie ha contestado, se guarda en el mismo toque, aunque la lectura aún no llegara", async () => {
    const leer = vi.fn(async () => null);
    const m = memoriaDeLoContestado(leer);
    void m.pedir();
    expect(await m.revisar()).toEqual({ visto: null });
    expect(await m.revisar()).toEqual({ visto: null });
    expect(leer).toHaveBeenCalledTimes(1);
  });

  it("una respuesta que llega con el toque no se tapa; ya a la vista, sí se guarda", async () => {
    const m = memoriaDeLoContestado(async () => noApto);
    void m.pedir();
    expect(await m.revisar()).toEqual({ error: CAMBIO_AL_ELEGIR });
    vi.advanceTimersByTime(1_000);
    expect(await m.revisar()).toEqual({ visto: { id: "n" } });
  });

  it("al releer, la misma sigue vista y otra no", async () => {
    let hay = noApto;
    const m = memoriaDeLoContestado(async () => hay);
    await m.pedir();
    vi.advanceTimersByTime(1_000);
    await m.pedir();
    expect(await m.revisar()).toEqual({ visto: { id: "n" } });
    hay = { ...noApto, id: "otra" };
    await m.pedir();
    expect(await m.revisar()).toEqual({ error: CAMBIO_AL_ELEGIR });
  });

  it("si no se pudo leer, lo dice y el siguiente toque vuelve a leer", async () => {
    const leer = vi.fn(async (): Promise<ValoracionVista | null> => null);
    leer.mockRejectedValueOnce(new Error("sin red")).mockRejectedValueOnce(new Error("sin red"));
    const m = memoriaDeLoContestado(leer);
    await m.pedir().catch(() => {});
    expect(await m.revisar()).toEqual({ error: SIN_LEER });
    expect(await m.revisar()).toEqual({ visto: null });
  });
});

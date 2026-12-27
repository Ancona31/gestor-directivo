import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let red = true;
vi.mock("@/lib/navegacion/sin-red", () => ({ sinRed: () => !red }));
const { empezarActualizacion, esperarLoDeAhora } = await import("./actualizando");

describe("esperar lo de ahora antes de guardar", () => {
  beforeEach(() => {
    red = true;
    vi.useFakeTimers();
    vi.stubGlobal("navigator", { onLine: true });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  it("sin lectura en camino no espera", async () => {
    red = false;
    expect(await esperarLoDeAhora(8_000)).toBe(true);
  });
  it("espera a que terminen todas", async () => {
    const [a, b] = [empezarActualizacion(), empezarActualizacion()];
    const listo = vi.fn();
    const espera = esperarLoDeAhora(8_000).then(listo);
    a();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(listo).not.toHaveBeenCalled();
    b();
    await espera;
    expect(listo).toHaveBeenCalledWith(true);
  });
  it("sin red, o si no llega a tiempo: no se pudo leer", async () => {
    const fin = empezarActualizacion();
    const espera = esperarLoDeAhora(8_000);
    await vi.advanceTimersByTimeAsync(8_000);
    expect(await espera).toBe(false);
    red = false;
    expect(await esperarLoDeAhora(8_000)).toBe(false);
    fin();
  });
});

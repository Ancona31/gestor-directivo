import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Pedido, Respuesta } from "./taller-trabajador";

const aqui = vi.fn<(...a: unknown[]) => Promise<string>>(async () => "aquí");
vi.mock("./procesar-foto", () => ({ TRABAJOS: { comprimir: (...a: unknown[]) => aqui(...a) } }));

/** Un Worker de mentira: cada prueba decide qué contesta. */
class WorkerFalso {
  static ultimo: WorkerFalso;
  static creados = 0;
  pedidos: Pedido[] = [];
  cerrado = false;
  onmessage: ((e: { data: Respuesta }) => void) | null = null;
  onerror: ((e: { preventDefault: () => void }) => void) | null = null;
  constructor() {
    WorkerFalso.ultimo = this;
    WorkerFalso.creados += 1;
  }
  postMessage(p: Pedido) {
    this.pedidos.push(p);
  }
  terminate() {
    this.cerrado = true;
  }
  decir(data: Respuesta) {
    this.onmessage?.({ data });
  }
}

const foto = new Blob(["foto"]);
let trabajar: typeof import("./taller").trabajar;
const comprimir = () => trabajar("comprimir", foto, 2000, "estudio");

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  aqui.mockClear();
  WorkerFalso.creados = 0;
  vi.stubGlobal("Worker", WorkerFalso);
  vi.stubGlobal("OffscreenCanvas", class {});
  ({ trabajar } = await import("./taller"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("quién procesa la foto", () => {
  it("el taller, y una a la vez", async () => {
    const a = comprimir();
    const b = comprimir();
    await vi.advanceTimersByTimeAsync(0);
    const w = WorkerFalso.ultimo;
    w.decir({ listo: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(w.pedidos).toHaveLength(1);
    w.decir({ id: w.pedidos[0].id, valor: "a" });
    await expect(a).resolves.toBe("a");
    await vi.advanceTimersByTimeAsync(0);
    expect(w.pedidos).toHaveLength(2);
    w.decir({ id: w.pedidos[1].id, valor: "b" });
    await expect(b).resolves.toBe("b");
    expect(aqui).not.toHaveBeenCalled();
    expect(WorkerFalso.creados).toBe(1);
  });

  it("sin Worker o sin OffscreenCanvas (Safari de antes de iOS 16.4), el hilo principal", async () => {
    vi.stubGlobal("OffscreenCanvas", undefined);
    await expect(comprimir()).resolves.toBe("aquí");
    expect(WorkerFalso.creados).toBe(0);
    expect(aqui).toHaveBeenCalledWith(foto, 2000, "estudio");
  });

  it("si el taller dice que no puede (OffscreenCanvas sin 2D), no se vuelve a abrir", async () => {
    const a = comprimir();
    await vi.advanceTimersByTimeAsync(0);
    WorkerFalso.ultimo.decir({ listo: false });
    await expect(a).resolves.toBe("aquí");
    await expect(comprimir()).resolves.toBe("aquí");
    expect(WorkerFalso.creados).toBe(1);
    expect(WorkerFalso.ultimo.cerrado).toBe(true);
  });

  it("si no termina de cargar (mala red), no se le espera; la siguiente ya lo usa", async () => {
    const a = comprimir();
    await vi.advanceTimersByTimeAsync(2_000);
    await expect(a).resolves.toBe("aquí");
    WorkerFalso.ultimo.decir({ listo: true });
    const b = comprimir();
    await vi.advanceTimersByTimeAsync(0);
    const w = WorkerFalso.ultimo;
    w.decir({ id: w.pedidos[0].id, valor: "b" });
    await expect(b).resolves.toBe("b");
    expect(WorkerFalso.creados).toBe(1);
  });

  it("lo que no puede, se detiene o no contesta se hace en el hilo principal", async () => {
    const fallas = [
      (w: WorkerFalso) => w.decir({ id: w.pedidos.at(-1)!.id, error: "HEIC" }),
      (w: WorkerFalso) => w.onerror?.({ preventDefault: () => undefined }),
      () => vi.advanceTimersByTimeAsync(30_000),
    ];
    for (const fallar of fallas) {
      const a = comprimir();
      await vi.advanceTimersByTimeAsync(0);
      WorkerFalso.ultimo.decir({ listo: true });
      await vi.advanceTimersByTimeAsync(0);
      await fallar(WorkerFalso.ultimo);
      await expect(a).resolves.toBe("aquí");
    }
    // El que falló una foto sigue abierto; el que se detuvo o calló se cierra y se abre otro.
    expect(WorkerFalso.creados).toBe(2);
    expect(WorkerFalso.ultimo.cerrado).toBe(true);
  });

  it("si nadie puede con una foto, lo dice y sigue con la siguiente", async () => {
    vi.stubGlobal("Worker", undefined);
    aqui.mockRejectedValueOnce(new Error("rota"));
    await expect(comprimir()).rejects.toThrow("rota");
    await expect(comprimir()).resolves.toBe("aquí");
  });
});

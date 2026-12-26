import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const acciones = vi.hoisted(() => ({
  prepararAdjuntoAccion: vi.fn(),
  confirmarAdjuntoAccion: vi.fn(),
}));
const subir = vi.hoisted(() => vi.fn());
vi.mock("./acciones-adjuntos", () => acciones);
vi.mock("./subida", () => ({
  subirConProgreso: subir,
  SubidaInterrumpida: class extends Error {},
}));

const guardado = new Map<string, string>();
beforeEach(() => {
  guardado.clear();
  const sessionStorage = {
    getItem: (k: string) => guardado.get(k) ?? null,
    setItem: (k: string, v: string) => void guardado.set(k, v),
    removeItem: (k: string) => void guardado.delete(k),
  };
  vi.stubGlobal("window", Object.assign(new EventTarget(), { sessionStorage }));
  vi.stubGlobal("navigator", { onLine: true });
  acciones.prepararAdjuntoAccion.mockResolvedValue({
    ok: true,
    valor: { archivoId: "archivo", urlFirmada: "url" },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("la sesión se bloquea o cambia de persona con una foto a medio subir", () => {
  it("se corta, se suelta y no se confirma; al volver se dice que una no terminó", async () => {
    const { empezarDeNuevo, soltarPorSesion, subidas } = await import("./subidas");
    let senal: AbortSignal | undefined;
    let terminar: () => void = () => undefined;
    subir.mockImplementation((_u, _a, _m, _p, s: AbortSignal) => {
      senal = s;
      return new Promise<void>((r) => (terminar = r));
    });
    const { fin } = subidas.mandar({
      tipo: "estudio",
      estanciaId: "e",
      paciente: "Paciente Prueba",
      que: "Radiografía",
      dePendiente: false,
      preparar: async () => ({
        archivo: new Blob(["ficticia"]),
        datos: { tipo: "estudio", mime: "image/jpeg", bytes: 8, modalidad: "rx" },
      }),
    });
    await vi.waitFor(() => expect(senal).toBeDefined());
    expect(soltarPorSesion()).toBe(true);
    expect(senal!.aborted).toBe(true);
    expect(subidas.lista()).toEqual([]);
    terminar();
    await fin;
    expect(acciones.confirmarAdjuntoAccion).not.toHaveBeenCalled();
    expect(JSON.stringify([...guardado])).not.toContain("Paciente");
    expect(empezarDeNuevo()).toBe(true);
    expect(soltarPorSesion()).toBe(false);
    expect(empezarDeNuevo()).toBe(false);
  });
});

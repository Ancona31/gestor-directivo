import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { alCerrarseLaSesion, alVencerLaSesion } from "./sesion-cerrada";

const pedir = vi.fn<() => Promise<Response>>();
const cerrada = vi.fn();
const vencida = vi.fn();
let leerApi: typeof import("./leer-api").leerApi;
let dejar: () => void;

beforeEach(async () => {
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("fetch", pedir);
  vi.resetModules();
  ({ leerApi } = await import("./leer-api"));
  cerrada.mockClear();
  vencida.mockClear();
  const quitar = [alCerrarseLaSesion(cerrada), alVencerLaSesion(vencida)];
  dejar = () => quitar.forEach((q) => q());
});
afterEach(() => {
  dejar();
  vi.unstubAllGlobals();
});

const de = (quien: string) => new Response("{}", { headers: { "x-quien": quien } });
const falla = (estado: number, cuerpo: object) => Response.json(cuerpo, { status: estado });

describe("leerApi y la sesión", () => {
  it("bloqueada o terminada (401): avisa para soltar lo de memoria y salir", async () => {
    pedir.mockResolvedValueOnce(falla(401, { error: "Tu sesión terminó.", sesionVencida: true }));
    await expect(leerApi("/x")).rejects.toMatchObject({ sesionVencida: true });
    expect(cerrada).toHaveBeenCalledOnce();
    expect(vencida).toHaveBeenCalledOnce();
  });

  it("«no se pudo comprobar» (503) o sin red no es sesión cerrada: solo falla", async () => {
    pedir.mockResolvedValueOnce(falla(503, { error: "No pudimos comprobar tu acceso." }));
    await expect(leerApi("/x")).rejects.toMatchObject({
      message: "No pudimos comprobar tu acceso.",
      sesionVencida: false,
    });
    pedir.mockRejectedValueOnce(new TypeError("sin red"));
    await expect(leerApi("/x")).rejects.toMatchObject({ sesionVencida: false });
    expect(cerrada).not.toHaveBeenCalled();
    expect(vencida).not.toHaveBeenCalled();
  });

  it("si contesta a nombre de otra persona, no se usa y se suelta lo anterior", async () => {
    pedir.mockResolvedValueOnce(de("a")).mockResolvedValueOnce(de("a"));
    await leerApi("/x");
    await leerApi("/x");
    expect(cerrada).not.toHaveBeenCalled();
    pedir.mockResolvedValueOnce(de("b"));
    await expect(leerApi("/x")).rejects.toMatchObject({ sesionVencida: true });
    expect(cerrada).toHaveBeenCalledOnce();
    // Su sesión sirve: no saca a nadie.
    expect(vencida).not.toHaveBeenCalled();
    // Desde ahí, ya es de quien está.
    pedir.mockResolvedValueOnce(de("b"));
    await expect(leerApi("/x")).resolves.toBeInstanceOf(Response);
  });
});

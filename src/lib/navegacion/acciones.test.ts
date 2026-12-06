import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  EVENTO_FALLO_ACCION,
  fallaDeAccion,
  fallaDeAccionCallada,
  llamarAccion,
  siFallaLaAccion,
} from "./acciones";
import { ocupacionesEnCurso } from "./momento-seguro";
import { EVENTO_VERSION_NUEVA } from "./version-nueva";

/** Ventana mínima: solo anota los eventos que se piden. */
let eventos: string[] = [];
beforeEach(() => {
  eventos = [];
  vi.stubGlobal("window", { dispatchEvent: (e: Event) => eventos.push(e.type) });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function desactualizado() {
  const e = new Error('Server Action "7f3a" was not found on the server.');
  e.name = "UnrecognizedActionError";
  return e;
}

describe("ayudante de acciones de servidor", () => {
  it("cliente desactualizado: pide la versión nueva y no el aviso de fallo", () => {
    expect(fallaDeAccion(desactualizado())).toBeNull();
    expect(eventos).toEqual([EVENTO_VERSION_NUEVA]);
  });

  it("otro error: aviso visible en vez de un vacío mudo", () => {
    expect(fallaDeAccion(new TypeError("Failed to fetch"))).toBeNull();
    expect(eventos).toEqual([EVENTO_FALLO_ACCION]);
  });

  it("callada: atiende la versión pero no avisa fallos pasajeros", () => {
    fallaDeAccionCallada(new TypeError("Failed to fetch"));
    expect(eventos).toEqual([]);
    fallaDeAccionCallada(desactualizado());
    expect(eventos).toEqual([EVENTO_VERSION_NUEVA]);
  });

  it("siFallaLaAccion devuelve el respaldo de quien llama y atiende la versión", () => {
    const h = siFallaLaAccion(() => ({ ok: false as const, error: "No hubo conexión." }));
    expect(h(new TypeError("Failed to fetch"))).toEqual({ ok: false, error: "No hubo conexión." });
    expect(eventos).toEqual([]);
    h(desactualizado());
    expect(eventos).toEqual([EVENTO_VERSION_NUEVA]);
  });

  it("llamarAccion cuenta el envío en curso mientras dura y lo suelta al terminar", async () => {
    let resolver: (v: number) => void = () => undefined;
    const p = llamarAccion(new Promise<number>((r) => (resolver = r)));
    expect(ocupacionesEnCurso().envio).toBe(1);
    resolver(7);
    expect(await p).toBe(7);
    expect(ocupacionesEnCurso().envio).toBe(0);
    expect(await llamarAccion(Promise.reject(desactualizado()))).toBeNull();
    expect(ocupacionesEnCurso().envio).toBe(0);
    expect(eventos).toEqual([EVENTO_VERSION_NUEVA]);
  });
});

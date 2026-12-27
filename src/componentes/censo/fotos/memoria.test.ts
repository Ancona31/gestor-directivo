import { afterEach, describe, expect, it, vi } from "vitest";
import { FallaDeLectura } from "@/lib/navegacion/leer-api";
import { crearMemoria } from "./memoria";

function armar(tope?: number) {
  const bajar = vi.fn(async (id: string) => new Blob([id.padEnd(10, ".")]));
  const registrar = vi.fn(async () => true);
  const bajarDe = vi.fn(async (url: string) => new Blob([url]));
  return { bajar, bajarDe, registrar, m: crearMemoria({ bajar, bajarDe, registrar, tope }) };
}

afterEach(() => void vi.useRealTimers());

describe("lo abierto en la ficha", () => {
  it("volver a abrir no baja de nuevo, pero sí registra su lectura", async () => {
    const { bajar, registrar, m } = armar();
    const primero = await m.blob("a");
    expect(registrar).not.toHaveBeenCalled(); // la primera se registra al pedir su dirección
    expect(await m.blob("a")).toBe(primero);
    expect(bajar).toHaveBeenCalledTimes(1);
    expect(registrar.mock.calls).toEqual([["a"]]);
  });

  it("cancelada a medias, volver a abrir empieza de nuevo; ya bajada, cerrar no la suelta", async () => {
    const { bajar, m } = armar();
    bajar.mockImplementationOnce(() => new Promise(() => undefined));
    const cierre = new AbortController();
    void m.blob("a", { senal: cierre.signal });
    cierre.abort();
    const otro = new AbortController();
    const b = await m.blob("a", { senal: otro.signal });
    expect(bajar).toHaveBeenCalledTimes(2);
    otro.abort();
    expect(await m.blob("a")).toBe(b);
    expect(bajar).toHaveBeenCalledTimes(2);
  });

  it("sin poder registrar no se enseña; al volver la red, sí, sin bajar otra vez", async () => {
    const { bajar, registrar, m } = armar();
    await m.blob("a");
    registrar.mockRejectedValueOnce(new FallaDeLectura("sin red"));
    await expect(m.blob("a")).rejects.toThrow("sin red");
    await m.blob("a");
    expect(bajar).toHaveBeenCalledTimes(1);
  });

  it("si la base ya no lo deja ver, se suelta y no se enseña", async () => {
    const { bajar, registrar, m } = armar();
    await m.blob("a");
    registrar.mockResolvedValueOnce(false);
    await expect(m.blob("a")).rejects.toThrow("ya no está disponible");
    await m.blob("a");
    expect(bajar).toHaveBeenCalledTimes(2);
  });

  it("con la sesión bloqueada o vencida se suelta todo", async () => {
    const { bajar, registrar, m } = armar();
    await m.blob("a");
    await m.blob("b");
    registrar.mockRejectedValueOnce(new FallaDeLectura("Tu sesión terminó", true));
    await expect(m.blob("a")).rejects.toThrow("Tu sesión terminó");
    await m.blob("b");
    expect(bajar.mock.calls.map(([id]) => id)).toEqual(["a", "b", "b"]);
  });

  it("al soltar no queda nada, ni lo que venía en camino", async () => {
    const { bajar, m } = armar();
    const enCamino = m.blob("a");
    m.soltar();
    await enCamino;
    await m.blob("a");
    expect(bajar).toHaveBeenCalledTimes(2);
  });

  it("usa la dirección que llegó firmada con la ficha, una vez y mientras vale", async () => {
    vi.useFakeTimers();
    const { bajar, bajarDe, registrar, m } = armar();
    m.sembrar({ a: { url: "u-a" }, b: { url: "u-b" } });
    await m.blob("a");
    expect(bajarDe.mock.calls.map(([url]) => url)).toEqual(["u-a"]);
    expect(registrar).not.toHaveBeenCalled();
    vi.advanceTimersByTime(55_000);
    await m.blob("b");
    expect(bajar.mock.calls.map(([id]) => id)).toEqual(["b"]);
  });

  it("una descarga fallida se puede reintentar", async () => {
    const { bajar, m } = armar();
    bajar.mockRejectedValueOnce(new Error("sin red"));
    await expect(m.blob("a")).rejects.toThrow("sin red");
    expect((await m.blob("a")).size).toBe(10);
  });

  it("al pasar el tope suelta lo que lleva más tiempo sin abrirse", async () => {
    const { bajar, m } = armar(25);
    await m.blob("a");
    await m.blob("b");
    await m.blob("a"); // «b» queda como la menos reciente
    await m.blob("c");
    await m.blob("a");
    expect(bajar).toHaveBeenCalledTimes(3);
    await m.blob("b");
    expect(bajar).toHaveBeenCalledTimes(4);
  });
});

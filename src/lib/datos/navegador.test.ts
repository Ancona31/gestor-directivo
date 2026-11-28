import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchSinCabecerasDeServidor } from "./navegador";

afterEach(() => vi.unstubAllGlobals());

describe("fetchSinCabecerasDeServidor", () => {
  it("quita x-dispositivo-* y conserva lo demás", async () => {
    let recibido: RequestInit | undefined;
    vi.stubGlobal("fetch", async (_: RequestInfo | URL, init?: RequestInit) => {
      recibido = init;
      return new Response(null);
    });
    await fetchSinCabecerasDeServidor("http://127.0.0.1:54321/rest/v1/x", {
      headers: { apikey: "k", "x-dispositivo-ip": "192.0.2.1", "X-Dispositivo-Navegador": "falso" },
    });
    const enviadas = new Headers(recibido?.headers);
    expect(enviadas.get("apikey")).toBe("k");
    expect(enviadas.has("x-dispositivo-ip")).toBe(false);
    expect(enviadas.has("x-dispositivo-navegador")).toBe(false);
  });
});

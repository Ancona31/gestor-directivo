import { beforeEach, describe, expect, it, vi } from "vitest";

const estadoDispositivo = vi.fn();
const usoSegundoFactor = vi.fn();
vi.mock("@/lib/datos/servidor", () => ({ clienteServidor: async () => ({}) }));
vi.mock("@/lib/datos/sesion", () => ({
  estadoDispositivo: (_: unknown, o: unknown) => estadoDispositivo(o),
  usoSegundoFactor: (_: unknown, o: unknown) => usoSegundoFactor(o),
}));

const { GET, POST } = await import("./route");

beforeEach(() => {
  estadoDispositivo.mockReset().mockResolvedValue(null);
  usoSegundoFactor.mockReset().mockResolvedValue(null);
});

describe("/api/actividad", () => {
  it("preguntar (GET) no cuenta como uso; el latido (POST) sí", async () => {
    await GET();
    expect(estadoDispositivo).toHaveBeenLastCalledWith({ marcar: false });
    expect(usoSegundoFactor).toHaveBeenLastCalledWith({ renovar: false });
    await POST();
    expect(estadoDispositivo).toHaveBeenLastCalledWith({ marcar: true });
    expect(usoSegundoFactor).toHaveBeenLastCalledWith({ renovar: true });
  });

  it("sin dispositivo es una respuesta; no poder leer, un 503 sin caché", async () => {
    expect(await (await GET()).json()).toEqual({ estado: "sin_dispositivo" });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    for (const f of [estadoDispositivo, usoSegundoFactor]) {
      f.mockRejectedValueOnce(new Error("sin respuesta"));
      const r = await GET();
      expect(r.status).toBe(503);
      expect(r.headers.get("cache-control")).toContain("no-store");
    }
  });
});

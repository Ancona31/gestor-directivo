import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Las cuatro lecturas por GET contestan igual ante una sesión bloqueada y ante no poder comprobarla. */
const sesionDeCaptura = vi.fn();
const rpc = vi.fn();
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  connection: async () => undefined,
  after: vi.fn(),
}));
vi.mock("@/lib/datos/servidor", () => ({
  clienteServidor: async () => ({ schema: () => ({ rpc }) }),
}));
vi.mock("@/lib/datos/censo/sesion", () => ({ sesionDeCaptura: () => sesionDeCaptura() }));
vi.mock("@/lib/servidor/privilegiado/miniaturas", () => ({ hacerMiniaturasFaltantes: vi.fn() }));
vi.mock("@/lib/servidor/privilegiado/archivos", () => ({ confirmarArchivoSubido: vi.fn() }));

const ID = "11111111-1111-4111-8111-111111111111";
const RUTAS = [
  ["ficha", `estancia=${ID}`, await import("./ficha/route")],
  ["evidencia", `estancia=${ID}&miniaturas=1`, await import("./evidencia/route")],
  ["direcciones", `archivos=${ID}`, await import("./adjuntos/direcciones/route")],
  ["registrar", `archivos=${ID}&registrar=1`, await import("./adjuntos/direcciones/route")],
  ["miniaturas", `archivos=${ID}`, await import("./adjuntos/miniaturas/route")],
] as const;

beforeEach(() => {
  rpc.mockReset().mockResolvedValue({ data: [], error: null });
  sesionDeCaptura.mockReset();
});

describe.each(RUTAS)("GET %s", (_, consulta, ruta) => {
  const pedir = () => ruta.GET(new NextRequest(`http://prueba/api?${consulta}`));

  it("sesión bloqueada o cerrada: 401, sin datos y sin leer nada", async () => {
    sesionDeCaptura.mockResolvedValue(null);
    const r = await pedir();
    expect(r.status).toBe(401);
    expect(await r.json()).toEqual({ ok: false, sesionVencida: true, error: expect.any(String) });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("no se pudo comprobar: 503, que no dice que la sesión terminó ni que no hay nada", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => undefined);
    sesionDeCaptura.mockRejectedValue(new Error("sin base"));
    const r = await pedir();
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({
      ok: false,
      error: "No pudimos comprobar tu acceso. Vuelve a intentarlo.",
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("con sesión: contesta sin caché y dice de quién es", async () => {
    sesionDeCaptura.mockResolvedValue({
      tipo: "dispositivo",
      sesion: { id: "equipo" },
      personalId: "persona",
    });
    const r = await pedir();
    expect(r.status).toBe(200);
    expect(r.headers.get("x-quien")).toBe("equipo.persona");
    expect(r.headers.get("cache-control")).toContain("no-store");
    await r.text();
  });
});

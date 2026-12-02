import { describe, expect, it, vi } from "vitest";

const redirect = vi.fn((destino: string) => {
  throw new Error(`redirect ${destino}`);
});
vi.mock("next/navigation", () => ({ redirect: (d: string) => redirect(d) }));
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("@/lib/datos/servidor", () => ({ clienteServidor: async () => ({}) }));
vi.mock("@/lib/datos/exigir-sesion", () => ({ fueraSinSesion: async () => undefined }));
vi.mock("@/lib/datos/sesion", () => ({
  sesionVigente: async () => null,
  jefeVigente: async () => null,
}));

const { exigirNombre } = await import("./exigir-captura");
type Captura = Parameters<typeof exigirNombre>[0];

describe("exigirNombre (0252: nadie captura a nombre de nadie)", () => {
  it("el dispositivo sin nombre va a «Elige tu nombre»", () => {
    const sinNombre = {
      tipo: "dispositivo",
      servicioId: "s",
      personalId: null,
    } as unknown as Captura;
    expect(() => exigirNombre(sinNombre)).toThrow("redirect /elige-nombre");
  });

  it("con nombre, o el jefe con su cuenta, sigue", () => {
    redirect.mockClear();
    exigirNombre({ tipo: "dispositivo", servicioId: "s", personalId: "r" } as unknown as Captura);
    exigirNombre({ tipo: "jefe", servicioId: "s", personalId: "j" } as unknown as Captura);
    expect(redirect).not.toHaveBeenCalled();
  });
});

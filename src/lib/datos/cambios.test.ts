import { describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "./cookies";
import { leerCambiosAlAbrir, leerCambiosDesde, leerCanalesDeCambios } from "./cambios";

const CURSOR = `${"a".repeat(16)}.1:2:`;
const ABRIR = {
  acceso: true,
  cursor: CURSOR,
  canales: ["cambios:servicio:1"],
  modulos: ["piso"],
};

function cliente(data: unknown, { error = null as unknown, token = "t" as string | null } = {}) {
  const rpc = vi.fn(async () => ({ data, error }));
  return {
    rpc,
    c: {
      schema: () => ({ rpc }),
      auth: {
        getSession: async () => ({
          data: { session: token && { access_token: token, expires_at: 9 } },
        }),
      },
    } as unknown as ClienteSupabase,
  };
}

describe("registro de cambios", () => {
  it("al abrir: cursor, canales y módulos", async () => {
    expect(await leerCambiosAlAbrir(cliente(ABRIR).c)).toEqual({
      cursor: CURSOR,
      canales: ["cambios:servicio:1"],
      modulos: ["piso"],
    });
    for (const x of [null, [], { acceso: false }])
      expect(await leerCambiosAlAbrir(cliente(x).c)).toBeNull();
    expect(await leerCambiosAlAbrir(cliente(ABRIR, { error: {} }).c)).toBeNull();
  });

  it("los canales van con el token de quien mira; sin sesión o sin acceso, nada", async () => {
    expect(await leerCanalesDeCambios(cliente(ABRIR).c)).toEqual({
      topicos: ["cambios:servicio:1"],
      token: "t",
      expira: 9_000,
    });
    expect(await leerCanalesDeCambios(cliente(ABRIR, { token: null }).c)).toBeNull();
    expect(await leerCanalesDeCambios(cliente({ acceso: false }).c)).toBeNull();
  });

  it("qué cambió: lo inventado pide todo y una falla no se calla", async () => {
    const bien = cliente({ acceso: true, cursor: CURSOR, completa: false, cambios: [] });
    expect(await leerCambiosDesde(bien.c, CURSOR)).toEqual({
      acceso: true,
      cursor: CURSOR,
      cambios: [],
    });
    expect(bien.rpc).toHaveBeenCalledWith("cambios_desde", { p_cursor: CURSOR });
    await leerCambiosDesde(bien.c, "x");
    expect(bien.rpc).toHaveBeenLastCalledWith("cambios_desde", {});
    await expect(leerCambiosDesde(cliente(null, { error: {} }).c, null)).rejects.toThrow();
    await expect(leerCambiosDesde(cliente({ raro: 1 }).c, null)).rejects.toThrow();
  });
});

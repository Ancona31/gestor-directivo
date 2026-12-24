import { describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "./cookies";
import { estadoCuenta, estadoDispositivo, jefeVigente, sesionVigente } from "./sesion";

/** Cliente de mentira: lo que diría el servicio de cuentas (getClaims) y la base (rpc). */
function cliente(claims: unknown, rpc = vi.fn(async () => ({ data: null, error: null }))) {
  return {
    c: {
      auth: { getClaims: async () => claims },
      schema: () => ({ rpc }),
    } as unknown as ClienteSupabase,
    rpc,
  };
}
const LECTURAS = { sesionVigente, jefeVigente, estadoDispositivo, estadoCuenta };
const anonima = { data: { claims: { sub: "s", is_anonymous: true } }, error: null };

describe("quién es la petición: sin sesión contra error de lectura", () => {
  it("sin sesión, o con una rechazada (vencida, revocada, mal firmada): null", async () => {
    for (const claims of [
      { data: null, error: null },
      ...[400, 401, 403].map((status) => ({ data: null, error: { status, message: "no" } })),
    ])
      for (const leer of Object.values(LECTURAS)) expect(await leer(cliente(claims).c)).toBeNull();
  });

  it("sin respuesta, saturado o caído: lanza, nunca null", async () => {
    for (const status of [undefined, 0, 408, 429, 500, 503])
      for (const leer of Object.values(LECTURAS))
        await expect(
          leer(cliente({ data: null, error: { status, message: "falla" } }).c),
        ).rejects.toThrow("No se pudo leer la sesión");
  });

  it("si la base falla, también lanza", async () => {
    const rpc = vi.fn(async () => ({ data: null, error: { message: "sin base" } }));
    await expect(estadoDispositivo(cliente(anonima, rpc as never).c)).rejects.toThrow("sin base");
  });
});

describe("estadoDispositivo: por omisión solo lee", () => {
  it("marca únicamente cuando se le pide", async () => {
    const { c, rpc } = cliente(anonima);
    await estadoDispositivo(c);
    expect(rpc).toHaveBeenLastCalledWith("fn_estado_sesion", { p_marcar: false });
    await estadoDispositivo(c, { marcar: true });
    expect(rpc).toHaveBeenLastCalledWith("fn_estado_sesion", {});
  });
});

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

  it("si la pantalla es de otra persona que la que está (1532), no hay sesión para ella", async () => {
    const error = { code: "42501", hint: "otra_persona", message: "Tu sesión terminó." };
    const rpc = vi.fn(async () => ({ data: null, error }));
    const cuenta = { data: { claims: { sub: "j", is_anonymous: false } }, error: null };
    expect(await sesionVigente(cliente(anonima, rpc as never).c)).toBeNull();
    expect(await jefeVigente(cliente(cuenta, rpc as never).c)).toBeNull();
  });
});

describe("la zona de la unidad llega en la misma lectura", () => {
  const con = (fila: unknown) => vi.fn(async () => ({ data: fila ? [fila] : [], error: null }));
  const cuenta = { data: { claims: { sub: "j", is_anonymous: false } }, error: null };

  it("la sesión: su fila de siempre y la zona, en un solo viaje", async () => {
    const rpc = con({ sesion: { id: "s", ambito: "personal" }, zona_horaria: "America/Cancun" });
    expect(await sesionVigente(cliente(anonima, rpc as never).c)).toEqual({
      id: "s",
      ambito: "personal",
      zonaHoraria: "America/Cancun",
    });
    expect(rpc.mock.calls).toEqual([["sesion_con_zona"]]);
    expect(await sesionVigente(cliente(anonima, con(null) as never).c)).toBeNull();
  });

  it("el jefe con su cuenta", async () => {
    const jefe = {
      id: "j",
      nombre_completo: "Jefa Prueba",
      servicio_id: "s",
      unidad_id: "u",
      tipo: "jefe",
    };
    const rpc = con({ jefe, zona_horaria: "America/Tijuana" });
    expect(await jefeVigente(cliente(cuenta, rpc as never).c)).toEqual({
      id: "j",
      nombre: "Jefa Prueba",
      servicioId: "s",
      unidadId: "u",
      titular: true,
      zonaHoraria: "America/Tijuana",
    });
    expect(rpc.mock.calls).toEqual([["jefe_con_zona"]]);
    expect(await jefeVigente(cliente(cuenta, con(null) as never).c)).toBeNull();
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

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  API_TELEGRAM_GATEWAY,
  estadoDelEnvio,
  estadoPorError,
  mandarCodigoPorTelegram,
  telefonoE164,
  telegramConfigurado,
  TTL_TELEGRAM,
} from "./telegram-codigos";

// Proveedor simulado: datos ficticios (teléfonos 999 555 01xx), nunca el servicio real.
const conToken = { TELEGRAM_GATEWAY_TOKEN: "token-de-prueba" };
const TELEFONO = "9995550177";
const CODIGO = "4829";

type Llamada = { metodo: string; cuerpo: Record<string, unknown>; cabeceras: HeadersInit };

function proveedor(respuestas: Record<string, unknown | Error>) {
  const llamadas: Llamada[] = [];
  const simulado = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const metodo = String(url).replace(`${API_TELEGRAM_GATEWAY}/`, "");
    llamadas.push({
      metodo,
      cuerpo: JSON.parse(String(init?.body ?? "{}")),
      cabeceras: init?.headers ?? {},
    });
    const r = respuestas[metodo];
    if (r instanceof Error) throw r;
    return new Response(JSON.stringify(r ?? { ok: false, error: "SIN_SIMULAR" }), { status: 200 });
  });
  return { simulado: simulado as unknown as typeof fetch, llamadas };
}

afterEach(() => vi.restoreAllMocks());

describe("Telegram Gateway (proveedor simulado)", () => {
  it("acepta códigos de 4 a 8 números (lo que acepta Telegram) y nada más", async () => {
    const ok = {
      checkSendAbility: { ok: true, result: { request_id: "req-1" } },
      sendVerificationMessage: { ok: true, result: { request_id: "req-1" } },
    };
    for (const codigo of ["4829", "48291735"]) {
      const { simulado, llamadas } = proveedor(ok);
      await mandarCodigoPorTelegram(
        { telefono: TELEFONO, codigo, tipo: "pin" },
        { entorno: conToken, fetch: simulado },
      );
      expect(llamadas[1].cuerpo.code).toBe(codigo);
    }
    for (const codigo of ["482", "482917355", "48 29", "482A"]) {
      const { simulado, llamadas } = proveedor(ok);
      await expect(
        mandarCodigoPorTelegram(
          { telefono: TELEFONO, codigo, tipo: "pin" },
          { entorno: conToken, fetch: simulado },
        ),
      ).rejects.toThrow();
      expect(llamadas).toHaveLength(0);
    }
  });

  it("entregado: revisa, manda con el request_id (sin cobrar dos veces) y el ttl máximo", async () => {
    const { simulado, llamadas } = proveedor({
      checkSendAbility: { ok: true, result: { request_id: "req-1", request_cost: 0.01 } },
      sendVerificationMessage: {
        ok: true,
        result: { request_id: "req-1", delivery_status: { status: "delivered", updated_at: 1 } },
      },
    });
    const r = await mandarCodigoPorTelegram(
      { telefono: TELEFONO, codigo: CODIGO, tipo: "alta" },
      { entorno: conToken, fetch: simulado },
    );
    expect(r).toEqual({ estado: "entregado", proveedorId: "req-1", error: null });
    expect(llamadas.map((l) => l.metodo)).toEqual(["checkSendAbility", "sendVerificationMessage"]);
    expect(llamadas[0].cuerpo).toEqual({ phone_number: "+529995550177" });
    expect(llamadas[1].cuerpo).toEqual({
      phone_number: "+529995550177",
      request_id: "req-1",
      code: CODIGO,
      ttl: TTL_TELEGRAM.alta,
      payload: "argus:alta",
    });
    expect(TTL_TELEGRAM.alta).toBe(3600);
    expect(llamadas[0].cabeceras).toMatchObject({ Authorization: "Bearer token-de-prueba" });
  });

  it("enviado pero aún sin confirmar: pendiente; el de PIN con ttl de 10 min", async () => {
    const { simulado, llamadas } = proveedor({
      checkSendAbility: { ok: true, result: { request_id: "req-2" } },
      sendVerificationMessage: {
        ok: true,
        result: { request_id: "req-2", delivery_status: { status: "sent" } },
      },
    });
    const r = await mandarCodigoPorTelegram(
      { telefono: TELEFONO, codigo: CODIGO, tipo: "pin" },
      { entorno: conToken, fetch: simulado },
    );
    expect(r.estado).toBe("pendiente");
    expect(llamadas[1].cuerpo.ttl).toBe(600);
  });

  it("sin Telegram en ese número: sin_telegram y no intenta mandar", async () => {
    const { simulado, llamadas } = proveedor({
      checkSendAbility: { ok: false, error: "PHONE_NUMBER_NOT_FOUND" },
    });
    const r = await mandarCodigoPorTelegram(
      { telefono: TELEFONO, codigo: CODIGO, tipo: "alta" },
      { entorno: conToken, fetch: simulado },
    );
    expect(r).toEqual({
      estado: "sin_telegram",
      proveedorId: null,
      error: "PHONE_NUMBER_NOT_FOUND",
    });
    expect(llamadas).toHaveLength(1);
  });

  it("sin saldo: sin_saldo", async () => {
    const { simulado } = proveedor({
      checkSendAbility: { ok: false, error: "BALANCE_NOT_ENOUGH" },
    });
    const r = await mandarCodigoPorTelegram(
      { telefono: TELEFONO, codigo: CODIGO, tipo: "alta" },
      { entorno: conToken, fetch: simulado },
    );
    expect(r.estado).toBe("sin_saldo");
  });

  it("fallo de red al mandar: fallo, sin reintentar (no cobra dos veces)", async () => {
    const { simulado, llamadas } = proveedor({
      checkSendAbility: { ok: true, result: { request_id: "req-3" } },
      sendVerificationMessage: new TypeError("fetch failed"),
    });
    const r = await mandarCodigoPorTelegram(
      { telefono: TELEFONO, codigo: CODIGO, tipo: "alta" },
      { entorno: conToken, fetch: simulado },
    );
    expect(r).toEqual({ estado: "fallo", proveedorId: "req-3", error: "sin respuesta" });
    expect(llamadas.filter((l) => l.metodo === "sendVerificationMessage")).toHaveLength(1);
  });

  it("tiempo agotado: fallo", async () => {
    const lento = vi.fn(
      (_url: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_, rechazar) =>
          init?.signal?.addEventListener("abort", () => rechazar(init.signal?.reason)),
        ),
    ) as unknown as typeof fetch;
    const r = await mandarCodigoPorTelegram(
      { telefono: TELEFONO, codigo: CODIGO, tipo: "alta" },
      { entorno: conToken, fetch: lento, esperaMs: 20 },
    );
    expect(r.estado).toBe("fallo");
  });

  it("sin token: no configurado, sin llamar a nadie", async () => {
    const { simulado, llamadas } = proveedor({});
    const r = await mandarCodigoPorTelegram(
      { telefono: TELEFONO, codigo: CODIGO, tipo: "alta" },
      { entorno: { TELEGRAM_GATEWAY_TOKEN: "  " }, fetch: simulado },
    );
    expect(r).toEqual({ estado: "no_configurado", proveedorId: null, error: null });
    expect(llamadas).toHaveLength(0);
    expect(telegramConfigurado({})).toBe(false);
    expect(telegramConfigurado(conToken)).toBe(true);
    expect(await estadoDelEnvio("req-1", { entorno: {}, fetch: simulado })).toBeNull();
  });

  it("nunca registra el código ni el teléfono", async () => {
    const avisos = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { simulado } = proveedor({
      checkSendAbility: { ok: false, error: "BALANCE_NOT_ENOUGH" },
    });
    await mandarCodigoPorTelegram(
      { telefono: TELEFONO, codigo: CODIGO, tipo: "alta" },
      { entorno: conToken, fetch: simulado },
    );
    const texto = avisos.mock.calls.flat().join(" ");
    expect(texto).not.toContain(CODIGO);
    expect(texto).not.toContain("5550177");
  });

  it("estado de un envío ya hecho y traducción de errores", async () => {
    const { simulado, llamadas } = proveedor({
      checkVerificationStatus: {
        ok: true,
        result: { request_id: "req-1", delivery_status: { status: "read" } },
      },
    });
    expect(await estadoDelEnvio("req-1", { entorno: conToken, fetch: simulado })).toBe("entregado");
    expect(llamadas[0].cuerpo).toEqual({ request_id: "req-1" });
    expect(estadoPorError("ACCESS_TOKEN_INVALID")).toBe("fallo");
    expect(estadoPorError("PHONE_NUMBER_INVALID")).toBe("sin_telegram");
    expect(estadoPorError(undefined)).toBe("fallo");
    expect(telefonoE164("9995550101")).toBe("+529995550101");
    expect(() => telefonoE164("999555010")).toThrow();
  });
});

describe("simulador de las pruebas e2e (TELEGRAM_GATEWAY_SIMULADO=1)", () => {
  const simulado = { TELEGRAM_GATEWAY_SIMULADO: "1" };

  it("responde según el teléfono y nunca llama a nadie", async () => {
    const red = vi.spyOn(globalThis, "fetch");
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const mandar = (final: string) =>
      mandarCodigoPorTelegram(
        { telefono: `99955501${final}`, codigo: CODIGO, tipo: "alta" },
        { entorno: simulado },
      );
    expect(telegramConfigurado(simulado)).toBe(true);
    expect((await mandar("01")).estado).toBe("entregado");
    expect((await mandar("91")).estado).toBe("sin_telegram");
    expect((await mandar("93")).estado).toBe("sin_saldo");
    expect((await mandar("92")).estado).toBe("fallo");
    expect((await mandar("92")).estado).toBe("entregado");
    const pendiente = await mandar("94");
    expect(pendiente.estado).toBe("pendiente");
    expect(await estadoDelEnvio(pendiente.proveedorId!, { entorno: simulado })).toBe("entregado");
    expect(red).not.toHaveBeenCalled();
  });

  it("en Vercel no tiene efecto", () => {
    expect(telegramConfigurado({ ...simulado, VERCEL: "1" })).toBe(false);
    expect(telegramConfigurado({ ...simulado, VERCEL_ENV: "production" })).toBe(false);
  });
});

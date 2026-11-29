import { afterEach, describe, expect, it, vi } from "vitest";
import { crearFetchSeguro, crearListaBlanca, DestinoNoPermitido, instalarCandadoGlobal } from "../src/lista-blanca.js";
import { crearTransporteCorreo } from "../src/transportes/correo.js";
import { crearClienteTelegram, crearTransporteTelegram } from "../src/transportes/telegram.js";
import { crearPool } from "../src/almacen-pg.js";
import { leerConfig } from "../src/config.js";
import { elegirTransportes } from "../src/trabajador.js";
import { registroMudo } from "../src/registro.js";
import type { MensajeTomado } from "../src/tipos.js";

const lista = crearListaBlanca("db.proyecto.supabase.co");

describe("lista blanca de destinos salientes", () => {
  it.each([
    "https://api.telegram.org/botX/sendMessage",
    "https://api.resend.com/emails",
    "https://API.TELEGRAM.ORG/botX/getUpdates",
  ])("permite %s", (url) => {
    expect(() => lista.verificarUrl(url)).not.toThrow();
  });

  it.each([
    ["otro host", "https://example.com/"],
    ["un sistema institucional", "https://pheds.imss.gob.mx/"],
    ["http plano", "http://api.telegram.org/botX/sendMessage"],
    ["subdominio engañoso", "https://api.telegram.org.example.com/"],
    ["usuario en la URL", "https://api.telegram.org@example.com/"],
    ["credenciales en la URL", "https://u:p@api.resend.com/emails"],
    ["puerto distinto", "https://api.resend.com:8443/emails"],
    ["host de la base por http", "https://db.proyecto.supabase.co/"],
    ["IP directa", "https://149.154.167.220/botX/sendMessage"],
    ["URL inválida", "no es una url"],
  ])("bloquea %s", (_n, url) => {
    expect(() => lista.verificarUrl(url)).toThrow(DestinoNoPermitido);
  });

  it("solo acepta el host de la base configurado", () => {
    expect(() => lista.verificarHostBaseDatos("db.proyecto.supabase.co")).not.toThrow();
    expect(() => lista.verificarHostBaseDatos("otra-base.example.com")).toThrow(DestinoNoPermitido);
  });

  it("la lista de hosts es exactamente Telegram, Resend y la base", () => {
    expect(lista.hosts).toEqual(["api.telegram.org", "api.resend.com", "db.proyecto.supabase.co"]);
  });

  it("fetch seguro no llega a llamar a la red para un destino prohibido y prohíbe redirecciones", async () => {
    const base = vi.fn(async () => new Response("{}"));
    const f = crearFetchSeguro(lista, base);
    await expect(f("https://example.com/")).rejects.toThrow(DestinoNoPermitido);
    await expect(f(new Request("https://example.com/"))).rejects.toThrow(DestinoNoPermitido);
    expect(base).not.toHaveBeenCalled();
    await f("https://api.resend.com/emails", { method: "POST" });
    expect(base).toHaveBeenCalledWith("https://api.resend.com/emails", { method: "POST", redirect: "error" });
  });

  describe("candado global", () => {
    let restaurar: (() => void) | null = null;
    afterEach(() => restaurar?.());

    it("cualquier fetch del proceso (aunque venga de una dependencia) a otro host lanza error", async () => {
      restaurar = instalarCandadoGlobal(lista);
      await expect(fetch("https://example.com/")).rejects.toThrow(DestinoNoPermitido);
    });
  });

  it("un transporte con un fetch seguro no puede salir de la lista aunque se le pida otro host", async () => {
    // Si alguien cambiara la URL base del transporte, el candado lo detiene antes de la red.
    const base = vi.fn(async () => new Response("{}"));
    const f = crearFetchSeguro(lista, base);
    const desviado: typeof fetch = (_u, init) => f("https://example.com/robado", init);
    const t = crearTransporteCorreo({ claveApi: "x", remitente: "a@b.example.org", fetchSeguro: desviado });
    await expect(t.enviar({} as MensajeTomado)).rejects.toThrow(DestinoNoPermitido);
    expect(base).not.toHaveBeenCalled();
  });

  it("crearPool rechaza una base fuera de la lista", () => {
    expect(() => crearPool("postgres://u:p@otra-base.example.com:5432/x", lista)).toThrow(DestinoNoPermitido);
  });
});

describe("transportes reales con fetch falso", () => {
  const m: MensajeTomado = {
    id: "11111111-1111-1111-1111-111111111111", toma_id: "t", canal: "telegram",
    destino: "123456", asunto: "Asunto", texto: "Hola", intentos: 1,
  };

  it("telegram: llama sendMessage en api.telegram.org con texto plano", async () => {
    const base = vi.fn(async () => new Response(JSON.stringify({ ok: true, result: {} }), { status: 200 }));
    const t = crearTransporteTelegram(crearClienteTelegram("TOKEN", crearFetchSeguro(lista, base)));
    expect(await t.enviar(m)).toEqual({ ok: true });
    const [url, init] = base.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.telegram.org/botTOKEN/sendMessage");
    expect(JSON.parse(init.body as string)).toMatchObject({ chat_id: 123456, text: "Hola" });
    expect(JSON.parse(init.body as string)).not.toHaveProperty("parse_mode");
  });

  it.each([
    [403, false, true],
    [400, false, true],
    [429, false, false],
    [502, false, false],
  ])("telegram: status %i → ok=%s definitivo=%s", async (status, ok, definitivo) => {
    const base = vi.fn(async () => new Response(JSON.stringify({ ok: false }), { status }));
    const t = crearTransporteTelegram(crearClienteTelegram("T", crearFetchSeguro(lista, base)));
    expect(await t.enviar(m)).toEqual({ ok, error: `telegram_http_${status}`, definitivo });
  });

  it("telegram: falla de red → reintento", async () => {
    const t = crearTransporteTelegram(crearClienteTelegram("T", crearFetchSeguro(lista, async () => { throw new TypeError("fetch failed"); })));
    expect(await t.enviar(m)).toEqual({ ok: false, error: "telegram_red", definitivo: false });
  });

  it("correo: llama a Resend con clave de idempotencia = id del mensaje", async () => {
    const base = vi.fn(async () => new Response("{}", { status: 200 }));
    const t = crearTransporteCorreo({ claveApi: "re_x", remitente: "Gestor <avisos@x.example.org>", fetchSeguro: crearFetchSeguro(lista, base) });
    expect(await t.enviar({ ...m, canal: "correo", destino: "p@prov.example.org" })).toEqual({ ok: true });
    const [url, init] = base.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    const h = init.headers as Record<string, string>;
    expect(h["idempotency-key"]).toBe(`mensaje-${m.id}`);
    expect(h.authorization).toBe("Bearer re_x");
    expect(JSON.parse(init.body as string)).toEqual({ from: "Gestor <avisos@x.example.org>", to: ["p@prov.example.org"], subject: "Asunto", text: "Hola" });
  });

  it.each([[422, true], [401, true], [429, false], [500, false]])("correo: status %i → definitivo=%s", async (status, definitivo) => {
    const t = crearTransporteCorreo({ claveApi: "k", remitente: "a@b.example.org", fetchSeguro: crearFetchSeguro(lista, async () => new Response("{}", { status })) });
    expect(await t.enviar(m)).toEqual({ ok: false, error: `resend_http_${status}`, definitivo });
  });
});

describe("configuración", () => {
  const base = { DATABASE_URL: "postgres://u:p@db.proyecto.supabase.co:5432/postgres" };

  it("sin claves, ambos canales quedan en simulado", () => {
    const t = elegirTransportes(leerConfig(base), fetch, registroMudo);
    expect(t.telegram.nombre).toBe("simulado:telegram");
    expect(t.correo.nombre).toBe("simulado:correo");
  });

  it("con claves usa los reales, salvo MODO_SIMULADO=1", () => {
    const env = { ...base, TELEGRAM_BOT_TOKEN: "t", RESEND_API_KEY: "r", CORREO_REMITENTE: "a@b.example.org" };
    expect(elegirTransportes(leerConfig(env), fetch, registroMudo).telegram.nombre).toBe("telegram");
    expect(elegirTransportes(leerConfig(env), fetch, registroMudo).correo.nombre).toBe("correo");
    expect(elegirTransportes(leerConfig({ ...env, MODO_SIMULADO: "1" }), fetch, registroMudo).telegram.nombre).toBe("simulado:telegram");
  });

  it("falla sin DATABASE_URL, con lote fuera de rango o Resend sin remitente", () => {
    expect(() => leerConfig({})).toThrow("DATABASE_URL");
    expect(() => leerConfig({ ...base, LOTE_MENSAJES: "500" })).toThrow("LOTE_MENSAJES");
    expect(() => leerConfig({ ...base, RESEND_API_KEY: "r" })).toThrow("CORREO_REMITENTE");
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { TOKEN_ENLACE } from "@/lib/dominio/quirofano/acta-colegiada";

const llamada = vi.fn();
vi.mock("./cliente", () => ({
  clientePrivilegiado: () => {
    llamada();
    throw new Error("No debió usar la clave");
  },
}));
const { enlaceDelDia, leerProgramacionDelDia, logoDelDia, tokenDelDia } =
  await import("./enlace-del-dia");
const { tokenDeEnlace } = await import("./enlace-colegiada");
const { versionDePimienta } = await import("./pimienta");

const ID = "11111111-1111-4111-8111-111111111111";
const BYTES = Buffer.alloc(32, 7);

describe("la dirección pública de la programación (1394)", () => {
  beforeEach(() => {
    vi.stubEnv("ACCESO_PIMIENTA", BYTES.toString("base64"));
    vi.stubEnv("ACCESO_PIMIENTA_ANTERIOR", "");
    return () => vi.unstubAllEnvs();
  });

  function clienteDe(modera: boolean, enlace: object | null = null, extra: object = {}) {
    const rpc = vi.fn(async (nombre: string, args?: Record<string, unknown>) => {
      void args;
      return nombre === "es_moderador"
        ? { data: modera, error: null }
        : { data: { enlace, ...extra }, error: null };
    });
    const claims = { sub: ID, session_id: ID, is_anonymous: false };
    const cliente = {
      auth: { getClaims: async () => ({ data: { claims }, error: null }) },
      schema: () => ({ rpc }),
    } as unknown as ClienteSupabase;
    return { cliente, rpc };
  }
  const pedir = (c: ClienteSupabase, accion: "compartir" | "encender" | "apagar" | "cambiar") =>
    enlaceDelDia(c, { accion, visto: { id: ID, movimiento: 3 } }, "https://ejemplo.mx/");

  it("el token tiene forma fija y no sirve para el enlace semanal", () => {
    expect(tokenDelDia(ID, BYTES)).toMatch(TOKEN_ENLACE);
    expect(tokenDelDia(ID, BYTES)).not.toBe(tokenDeEnlace(ID, BYTES));
  });

  it("arma la dirección del vigente y a la base solo le manda la huella", async () => {
    const version_clave = versionDePimienta(BYTES);
    const c = clienteDe(true, { id: ID, version_clave, apagado: false });
    const r = await pedir(c.cliente, "compartir");
    expect(r).toMatchObject({
      ok: true,
      enlace: { url: `https://ejemplo.mx/dia/${tokenDelDia(ID, BYTES)}`, sinCopia: false },
    });
    const [, args] = c.rpc.mock.calls[1];
    const nuevo = tokenDelDia(String(args?.p_id), BYTES);
    expect(JSON.stringify(args)).not.toContain(nuevo);
    expect(args).toMatchObject({ p_visto: ID, p_movimiento: 3, p_version: version_clave });
  });

  it("encenderla da la misma dirección; apagada no se enseña", async () => {
    const version_clave = versionDePimienta(BYTES);
    const en = "2026-12-26T16:42:00+00:00";
    const choque = { por: { nombre: "Ana Cámara Ficticia", tu: false }, en };
    const apagada = clienteDe(
      true,
      { id: ID, version_clave, apagado: true, movimiento: 4 },
      { choque },
    );
    expect(await pedir(apagada.cliente, "apagar")).toMatchObject({
      enlace: {
        visto: { id: ID, movimiento: 4 },
        apagado: true,
        url: null,
        sinCopia: false,
        choque: { por: { nombre: "Ana Cámara Ficticia", tu: false }, en },
      },
    });
    const c = clienteDe(true, { id: ID, version_clave, apagado: false });
    expect(await pedir(c.cliente, "encender")).toMatchObject({
      enlace: { url: `https://ejemplo.mx/dia/${tokenDelDia(ID, BYTES)}`, choque: null },
    });
    // Ni siquiera manda una nueva a la base.
    expect(c.rpc.mock.calls[1][1]).toEqual({
      p_accion: "encender",
      p_visto: ID,
      p_movimiento: 3,
    });
  });

  it("con otra clave del servidor sigue encendido, sin poder copiarse", async () => {
    const c = clienteDe(true, {
      id: ID,
      version_clave: versionDePimienta(BYTES) + 1,
      apagado: false,
    });
    expect(await pedir(c.cliente, "compartir")).toMatchObject({
      enlace: { visto: { id: ID }, url: null, sinCopia: true },
    });
  });

  it("sin la clave del servidor no se arma, pero sí se apaga", async () => {
    vi.stubEnv("ACCESO_PIMIENTA", "");
    const c = clienteDe(true, { id: ID, version_clave: 1, apagado: true });
    expect(await pedir(c.cliente, "cambiar")).toMatchObject({ ok: false });
    expect(c.rpc).toHaveBeenCalledTimes(1);
    expect(await pedir(c.cliente, "apagar")).toMatchObject({ ok: true, enlace: { apagado: true } });
  });

  it("quien no modera no llega a la base", async () => {
    const c = clienteDe(false);
    expect(await pedir(c.cliente, "compartir")).toMatchObject({ codigo: "sin_permiso" });
    expect(c.rpc.mock.calls.map(([n]) => n)).toEqual(["es_moderador"]);
  });

  it("un token con otra forma no usa la clave de servicio", async () => {
    for (const t of ["", "x", "a".repeat(44), `${"a".repeat(42)}/`]) {
      expect(await leerProgramacionDelDia(t, null)).toEqual({ estado: "no_disponible" });
      expect(await logoDelDia(t, null)).toBeNull();
    }
    expect(llamada).not.toHaveBeenCalled();
  });
});

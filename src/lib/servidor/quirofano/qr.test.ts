import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { canjearQr, esTokenConForma, huellaToken } from "./qr";

/** Un cliente que responde lo que se le diga a `cirugia_de_token` y anota lo que recibió. */
function cliente(respuesta: { data?: unknown; error?: { code: string; message: string } | null }) {
  const rpc = vi.fn(async () => ({ data: respuesta.data ?? null, error: respuesta.error ?? null }));
  return { c: { schema: () => ({ rpc }) } as unknown as ClienteSupabase, rpc };
}

const TOKEN = "a".repeat(64);

describe("QR de cierre", () => {
  it("la huella es el sha256 del texto, como la guarda la base (bytea)", () => {
    expect(huellaToken("abc")).toBe(`\\x${createHash("sha256").update("abc").digest("hex")}`);
    expect(huellaToken(TOKEN)).toMatch(/^\\x[0-9a-f]{64}$/);
  });

  it("solo canjea tokens con forma; nunca manda el token en claro", async () => {
    expect(esTokenConForma("corto")).toBe(false);
    expect(esTokenConForma("con espacios y más de dieciséis")).toBe(false);
    const { c, rpc } = cliente({ data: "00000000-0000-0000-0000-000000000001" });
    expect(await canjearQr(c, "corto")).toMatchObject({ resultado: "no_sirve" });
    expect(rpc).not.toHaveBeenCalled();
    expect(await canjearQr(c, TOKEN)).toEqual({
      resultado: "ok",
      cirugiaId: "00000000-0000-0000-0000-000000000001",
    });
    expect(rpc).toHaveBeenCalledWith("cirugia_de_token", { p_hash: huellaToken(TOKEN) });
  });

  it("sin sesión del servicio pide nombre y PIN; usado y ajeno lo dicen", async () => {
    const sin = cliente({ error: { code: "42501", message: "Sin sesión con permiso de captura" } });
    expect(await canjearQr(sin.c, TOKEN)).toEqual({ resultado: "identificarse" });
    const usado = cliente({
      error: { code: "P0001", message: "Este QR ya se usó: la cirugía ya quedó registrada" },
    });
    expect(await canjearQr(usado.c, TOKEN)).toMatchObject({ resultado: "usado" });
    const ajeno = cliente({ error: { code: "P0002", message: "otro" } });
    expect(await canjearQr(ajeno.c, TOKEN)).toEqual({
      resultado: "no_sirve",
      mensaje: "Este QR no es de tu servicio o ya no sirve.",
    });
  });
});

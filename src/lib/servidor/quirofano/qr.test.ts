import { describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { canjearQr, esTokenConForma } from "./qr";

/** Un cliente que responde lo que se le diga a `cirugia_de_qr` y anota lo que recibió. */
function cliente(respuesta: {
  data?: unknown;
  error?: { code: string; message: string; hint?: string } | null;
  /** Lo que contesta el servicio de cuentas. */
  cuentas?: { status?: number; message: string } | null;
}) {
  const rpc = vi.fn(async () => ({ data: respuesta.data ?? null, error: respuesta.error ?? null }));
  const getClaims = async () => ({ data: null, error: respuesta.cuentas ?? null });
  return {
    c: { schema: () => ({ rpc }), auth: { getClaims } } as unknown as ClienteSupabase,
    rpc,
  };
}

/** El QR estable de una cirugía (0966) y uno impreso antes (token base64url de 43). */
const QR = "a".repeat(64);
const VIEJO = "Ab-_".repeat(10) + "xyz";

const FALLA = {
  resultado: "sin_comprobar",
  mensaje: "No pudimos comprobar tu acceso. Vuelve a intentarlo.",
};

describe("QR de cierre (uno por cirugía)", () => {
  it("solo canjea códigos con forma; la base recibe el código y resuelve los dos tipos", async () => {
    expect(esTokenConForma("corto")).toBe(false);
    expect(esTokenConForma("con espacios y más de dieciséis")).toBe(false);
    const { c, rpc } = cliente({ data: "00000000-0000-0000-0000-000000000001" });
    expect(await canjearQr(c, "corto")).toMatchObject({ resultado: "no_sirve" });
    expect(rpc).not.toHaveBeenCalled();
    for (const codigo of [QR, VIEJO]) {
      expect(await canjearQr(c, codigo)).toEqual({
        resultado: "ok",
        cirugiaId: "00000000-0000-0000-0000-000000000001",
      });
      expect(rpc).toHaveBeenLastCalledWith("cirugia_de_qr", { p_codigo: codigo });
    }
  });

  it("sin sesión del servicio pide nombre y PIN; ajeno no sirve", async () => {
    const sin = cliente({ error: { code: "42501", message: "Sin sesión con permiso de captura" } });
    expect(await canjearQr(sin.c, QR)).toEqual({ resultado: "identificarse" });
    const ajeno = cliente({ error: { code: "P0002", message: "otro" } });
    expect(await canjearQr(ajeno.c, QR)).toEqual({
      resultado: "no_sirve",
      mensaje: "Este QR no es de tu servicio o ya no sirve.",
    });
  });

  it("«no pude leer» no es «no estás registrado»: ni pide el nombre ni deja entrar", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
    for (const code of ["", "57014", "PGRST002", "PGRST202", "XX000"]) {
      const falla = cliente({ error: { code, message: "TypeError: fetch failed" } });
      expect(await canjearQr(falla.c, QR), code).toEqual(FALLA);
    }
    expect(await canjearQr(cliente({}).c, QR)).toEqual(FALLA);
    // El servicio de cuentas no contestó: la base ve la petición como si no trajera sesión.
    const error = { code: "42501", message: "Sin sesión con permiso de captura" };
    for (const cuentas of [{ message: "fetch failed" }, { status: 503, message: "x" }])
      expect(await canjearQr(cliente({ error, cuentas }).c, QR)).toEqual(FALLA);
    // De verdad sin sesión, vencida o rechazada: nombre y PIN.
    for (const code of ["42501", "PGRST301"])
      for (const cuentas of [null, { status: 401, message: "x" }])
        expect(await canjearQr(cliente({ error: { code, message: "x" }, cuentas }).c, QR)).toEqual({
          resultado: "identificarse",
        });
    consola.mockRestore();
  });

  it("dice en llano cómo terminó la cirugía (el estado viene en el hint)", async () => {
    for (const hint of ["realizada", "suspendida", "cancelada", "sin_fecha"] as const) {
      const t = cliente({ error: { code: "P0001", message: `Mensaje ${hint}`, hint } });
      expect(await canjearQr(t.c, QR)).toEqual({ resultado: hint, mensaje: `Mensaje ${hint}` });
    }
    const raro = cliente({ error: { code: "P0001", message: "" } });
    expect(await canjearQr(raro.c, QR)).toMatchObject({ resultado: "realizada" });
  });
});

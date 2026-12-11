import { createHash } from "node:crypto";
import type { ClienteSupabase } from "@/lib/datos/cookies";

/**
 * El QR de cierre de la hoja quirúrgica (Q3B; lo emite e imprime Q3A): `/q/<token>`.
 *
 * Contrato del token (`privado.tokens_recurso`, tipo 'cierre_cirugia', con servicio y unidad):
 *  - texto de 16 a 128 caracteres [A-Za-z0-9_-] (Q3A elige cuántos; la prueba usa 64 hexadecimales);
 *  - en la base se guarda SOLO su huella: sha256 del texto en UTF-8 (`token_hash`, 32 bytes);
 *  - lo canjea `app.cirugia_de_token(p_hash)` con la sesión de captura del MISMO servicio (jefe,
 *    suplente, médico de base, residente, con nombre): devuelve la cirugía;
 *  - cerrar, suspender o cancelar consume TODOS los tokens vivos de esa cirugía: el QR ya no sirve.
 */

const FORMA = /^[A-Za-z0-9_-]{16,128}$/;

export const esTokenConForma = (token: string) => FORMA.test(token);

/** Huella del token como la guarda la base: `\x` + sha256 en hexadecimal (bytea para PostgREST). */
export function huellaToken(token: string): string {
  return `\\x${createHash("sha256").update(token, "utf8").digest("hex")}`;
}

export type CanjeQr =
  | { resultado: "ok"; cirugiaId: string }
  /** Sin sesión de captura del servicio (o sin nombre): pedir nombre y PIN. */
  | { resultado: "identificarse" }
  | { resultado: "usado" | "no_sirve"; mensaje: string };

export async function canjearQr(cliente: ClienteSupabase, token: string): Promise<CanjeQr> {
  if (!esTokenConForma(token)) return { resultado: "no_sirve", mensaje: "Este QR no sirve." };
  const { data, error } = await cliente
    .schema("app")
    .rpc("cirugia_de_token", { p_hash: huellaToken(token) });
  if (!error && typeof data === "string") return { resultado: "ok", cirugiaId: data };
  if (error?.code === "42501" || error?.code === "PGRST301" || !error)
    return { resultado: "identificarse" };
  if (error.code === "P0001")
    return {
      resultado: "usado",
      mensaje: error.message || "Este QR ya se usó: la cirugía ya quedó registrada.",
    };
  if (error.code === "P0002")
    return {
      resultado: "no_sirve",
      mensaje: "Este QR no es de tu servicio o ya no sirve.",
    };
  return { resultado: "identificarse" };
}

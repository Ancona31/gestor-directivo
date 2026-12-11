import { createHash } from "node:crypto";
import type { ClienteSupabase } from "@/lib/datos/cookies";

/**
 * Token de cierre de la hoja quirúrgica (Q3A, 0931). Solo servidor.
 *
 * Crear: `app.fn_emitir_hojas_quirurgicas(p_fecha, p_programaciones, p_clave)` pone uno NUEVO por
 * hoja impresa: 32 bytes aleatorios en base64url sin relleno (43 caracteres). La base guarda solo
 * su sha256 en `privado.tokens_recurso` (tipo `cierre_cirugia`, `recurso_id` = la cirugía, con
 * `servicio_id` y `unidad_id`, `expira_en` = 30 días después de la fecha). El QR lleva
 * `<origen>/q/<token>`. Los de impresiones anteriores siguen sirviendo hasta que la cirugía se
 * cierre (el cierre consume los suyos: `consumido_en`) o caduquen.
 *
 * Validar: `app.cirugia_de_token(p_hash bytea) → uuid` con el sha256 del texto en UTF-8 y la sesión
 * de alguien del servicio (jefe, suplente, médico de base, residente). Null si no existe, es de
 * otro servicio o unidad, se consumió o caducó. No lo consume.
 */
export function tokenCierreValido(token: unknown): token is string {
  return typeof token === "string" && /^[A-Za-z0-9_-]{43}$/.test(token);
}

/** sha256 del token, como lo recibe `app.cirugia_de_token` por PostgREST (bytea «\x…»). */
export function hashTokenCierre(token: string): string {
  return `\\x${createHash("sha256").update(token, "utf8").digest("hex")}`;
}

/** La cirugía del token (el texto de `/q/<token>`), o null. */
export async function cirugiaDeTokenCierre(
  cliente: ClienteSupabase,
  token: string,
): Promise<string | null> {
  if (!tokenCierreValido(token)) return null;
  const { data, error } = await cliente
    .schema("app")
    .rpc("cirugia_de_token", { p_hash: hashTokenCierre(token) });
  return error || typeof data !== "string" ? null : data;
}

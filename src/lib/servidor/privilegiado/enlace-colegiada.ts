import { createHash, createHmac } from "node:crypto";
import {
  programacionPublicaDeLaBase,
  RUTA_PROGRAMACION_PUBLICA,
  TOKEN_ENLACE,
  type ProgramacionPublica,
} from "@/lib/dominio/quirofano/acta-colegiada";
import { clientePrivilegiado } from "./cliente";
import { comoBytea } from "./pimienta";

/**
 * El enlace público de la colegiada (0993; siempre el mismo desde 1489; especificación §6.7), del lado de
 * quien lo abre. Lo del moderador, igual para los dos enlaces fijos, está en enlace-del-dia.ts.
 *
 * El token se deriva aquí: HMAC-SHA256(pimienta del servidor, «argus:enlace-colegiada:<id>») en
 * base64url (43 caracteres); la base guarda SOLO su sha256. Así el moderador puede volver a copiar el
 * enlace cuando quiera sin que la base lo sepa nunca; `version_clave` dice con qué pimienta se derivó.
 *
 * Sin ids libres: la «sesión» es el token. PRIMERO se valida su forma y solo entonces, con la clave de
 * servicio, se pregunta a app.programacion_publica o a su huella (solo service_role), que buscan por el
 * hash, frenan por origen a quien prueba enlaces y contestan SOLO lo publicado. Nada más usa la clave.
 */

const PREFIJO = "argus:enlace-colegiada:";

/** El token de un enlace (puro: lo usan las pruebas). */
export function tokenDeEnlace(id: string, pimienta: Buffer): string {
  return createHmac("sha256", pimienta)
    .update(PREFIJO + id)
    .digest("base64url");
}

export function hashDeToken(token: string): Buffer {
  return createHash("sha256").update(token, "utf8").digest();
}

export function urlDeEnlace(origen: string, token: string): string {
  return `${origen.replace(/\/+$/, "")}${RUTA_PROGRAMACION_PUBLICA}/${token}`;
}

/**
 * Lo que ve quien abre el enlace. Un token con otra forma no llega a la base (no hay a quién
 * preguntar). `ip`: la del cliente según la plataforma (para el freno), o null.
 */
export async function leerProgramacionPublica(
  token: string,
  ip: string | null,
): Promise<ProgramacionPublica> {
  if (!TOKEN_ENLACE.test(token)) return { estado: "no_disponible" };
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("programacion_publica", {
      p_hash: comoBytea(hashDeToken(token)),
      p_ip: ip ?? "",
    });
  if (error) throw new Error("No se pudo leer la programación.");
  return programacionPublicaDeLaBase(data);
}

/** ¿Sigue abriendo, y con qué huella? Null: ya no. La página abierta la pregunta cada pocos segundos. */
export async function huellaDeLaColegiada(
  token: string,
  ip: string | null,
): Promise<string | null> {
  if (!TOKEN_ENLACE.test(token)) return null;
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("programacion_publica_huella", {
      p_hash: comoBytea(hashDeToken(token)),
      p_ip: ip ?? "",
    });
  if (error) throw new Error("No se pudo comprobar el enlace.");
  return typeof data === "string" ? data : null;
}

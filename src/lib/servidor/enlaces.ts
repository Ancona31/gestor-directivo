import { headers } from "next/headers";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { origenPublico } from "./origen";

/**
 * Enlaces de acceso por persona (0050), del lado del servidor. Sin la clave de servicio: corre
 * con la sesión del jefe y la base (app.fn_crear_enlace_persona) comprueba que lo es.
 *
 * No es una Server Action: el token en claro solo vive dentro del servidor. La acción de la
 * ficha lo devuelve una vez al jefe para copiarlo; una función futura ("Enviar enlace" por
 * Telegram) puede llamar a crearEnlaceDePersona y encolar la URL en mensajes_salientes sin que
 * el jefe la vea ni la copie.
 */

/** URL pública del canje para un token, con el origen público de la app (./origen). */
export async function urlDelEnlace(token: string): Promise<string> {
  return `${origenPublico(await headers())}/e/${token}`;
}

/**
 * Crea (o regenera) el enlace de una persona: el anterior deja de servir y sus dispositivos
 * quedan fuera. Devuelve el token y su URL, una sola vez (la base guarda solo la huella).
 */
export async function crearEnlaceDePersona(
  cliente: ClienteSupabase,
  personaId: string,
): Promise<{ token: string; url: string }> {
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_crear_enlace_persona", { persona: personaId });
  if (error || !data) {
    const motivo = new Error(error?.message ?? "sin token");
    (motivo as Error & { code?: string }).code = error?.code;
    throw motivo;
  }
  return { token: data, url: await urlDelEnlace(data) };
}

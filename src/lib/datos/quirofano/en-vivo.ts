/**
 * Lecturas de Quirófano en vivo (0851) con el cliente que se reciba: el canal privado de la unidad
 * (`app.quirofano_canal()` + el token de la sesión de quien mira) y la huella de lo que se ve entre
 * dos fechas (`app.quirofano_version`). No conocen Next: las acciones de
 * `src/lib/servidor/quirofano/en-vivo.ts` les pasan el cliente de la sesión. La unidad la decide la
 * base, nunca el llamador. Cualquier falla es null; ninguna escribe nada.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { CanalEnVivo } from "@/lib/en-vivo/tipos";

/** Proveedor, kiosko o sin sesión: null. */
export async function leerCanalQuirofano(cliente: ClienteSupabase): Promise<CanalEnVivo | null> {
  try {
    const [{ data: topico, error }, { data: sesion }] = await Promise.all([
      cliente.schema("app").rpc("quirofano_canal"),
      cliente.auth.getSession(),
    ]);
    const s = sesion.session;
    if (error || typeof topico !== "string" || !topico || !s?.access_token) return null;
    return { topico, token: s.access_token, expira: (s.expires_at ?? 0) * 1000 };
  } catch {
    return null;
  }
}

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** A lo más 62 días (lo acota la base). */
export async function leerVersionQuirofano(
  cliente: ClienteSupabase,
  desde: string,
  hasta: string,
): Promise<string | null> {
  if (!FECHA.test(desde) || !FECHA.test(hasta)) return null;
  try {
    const { data, error } = await cliente
      .schema("app")
      .rpc("quirofano_version", { p_desde: desde, p_hasta: hasta });
    return error || typeof data !== "string" ? null : data;
  } catch {
    return null;
  }
}

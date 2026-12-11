"use server";

import { clienteServidor } from "@/lib/datos/servidor";
import type { CanalEnVivo } from "@/lib/en-vivo/tipos";

/**
 * Quirófano en vivo (0851): lo que el navegador necesita para oír los cambios de SU unidad.
 *
 *  - `canalQuirofanoAccion`: el tema privado `quirofano:<unidad>` (lo decide la base con la sesión:
 *    `app.quirofano_canal()`) y el token de la sesión de quien mira, para que Realtime lo autorice
 *    con SU sesión. Proveedor, kiosko o sin sesión: null.
 *  - `versionQuirofanoAccion`: la huella de lo que se ve entre dos fechas (`app.quirofano_version`,
 *    a lo más 62 días). La pantalla la compara al suscribirse, al volver a la pestaña y, sin canal,
 *    en el sondeo de respaldo.
 *
 * La unidad nunca viene del cliente. Ninguna escribe nada.
 */
export async function canalQuirofanoAccion(): Promise<CanalEnVivo | null> {
  try {
    const cliente = await clienteServidor();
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

export async function versionQuirofanoAccion(desde: string, hasta: string): Promise<string | null> {
  if (!FECHA.test(desde) || !FECHA.test(hasta)) return null;
  try {
    const cliente = await clienteServidor();
    const { data, error } = await cliente
      .schema("app")
      .rpc("quirofano_version", { p_desde: desde, p_hasta: hasta });
    return error || typeof data !== "string" ? null : data;
  } catch {
    return null;
  }
}

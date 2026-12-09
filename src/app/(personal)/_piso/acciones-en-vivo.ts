"use server";

import { leerHuellaEnVivo } from "@/lib/datos/en-vivo";
import { clienteServidor } from "@/lib/datos/servidor";
import type { CanalEnVivo } from "@/lib/en-vivo/tipos";

/**
 * En vivo (u4; Ángel, 4 dic): lo que el navegador necesita para oír los cambios de su servicio.
 *
 *  - `canalEnVivoAccion`: el tema privado del servicio (lo decide la base con la sesión:
 *    `app.en_vivo_canal()`, 0590) y el token de la sesión de quien mira, para que el canal se
 *    autorice con SU sesión (RLS de realtime.messages). Es el mismo token que ya vive en sus
 *    cookies; la clave de servicio nunca sale de `privilegiado/`.
 *  - `versionEnVivoAccion`: la huella barata del servicio (`app.en_vivo_version()`). La pantalla
 *    la compara con la huella con que se pintó al quedar suscrito el canal, al volver a la pestaña
 *    y, sin canal, en el sondeo de respaldo (q2). Si cambió, pide datos frescos una vez.
 *
 * Ninguna marca actividad ni escribe nada. Sin sesión: null.
 */
export async function canalEnVivoAccion(): Promise<CanalEnVivo | null> {
  try {
    const cliente = await clienteServidor();
    const [{ data: topico, error }, { data: sesion }] = await Promise.all([
      cliente.schema("app").rpc("en_vivo_canal"),
      cliente.auth.getSession(),
    ]);
    const s = sesion.session;
    if (error || typeof topico !== "string" || !topico || !s?.access_token) return null;
    return { topico, token: s.access_token, expira: (s.expires_at ?? 0) * 1000 };
  } catch {
    return null;
  }
}

export async function versionEnVivoAccion(): Promise<string | null> {
  try {
    return await leerHuellaEnVivo(await clienteServidor());
  } catch {
    return null;
  }
}

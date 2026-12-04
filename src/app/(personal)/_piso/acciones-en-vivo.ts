"use server";

import { clienteServidor } from "@/lib/datos/servidor";
import type { CanalEnVivo } from "@/lib/en-vivo/tipos";

/**
 * En vivo (u4; Ángel, 4 dic): lo que el navegador necesita para oír los cambios de su servicio.
 *
 *  - `canalEnVivoAccion`: el tema privado del servicio (lo decide la base con la sesión:
 *    `app.en_vivo_canal()`, 0590) y el token de la sesión de quien mira, para que el canal se
 *    autorice con SU sesión (RLS de realtime.messages). Es el mismo token que ya vive en sus
 *    cookies; la clave de servicio nunca sale de `privilegiado/`.
 *  - `versionEnVivoAccion`: la huella barata del servicio para el sondeo de respaldo, cuando el
 *    canal no está conectado. Si cambia, la pantalla pide datos frescos.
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
    const cliente = await clienteServidor();
    const { data, error } = await cliente.schema("app").rpc("en_vivo_version");
    return error || typeof data !== "string" ? null : data;
  } catch {
    return null;
  }
}

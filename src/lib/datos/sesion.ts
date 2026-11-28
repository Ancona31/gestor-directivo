import type { Database } from "@/tipos/bd";
import type { ClienteSupabase } from "./cookies";

export type SesionDispositivo = Database["public"]["Tables"]["sesiones_dispositivo"]["Row"];

/**
 * Sesión de dispositivo vigente de quien llama (app.sesion(): existe, no está revocada y su
 * servicio está activo), o null. Es la misma comprobación en la que se apoya la RLS.
 */
export async function sesionVigente(cliente: ClienteSupabase): Promise<SesionDispositivo | null> {
  const { data: claims } = await cliente.auth.getClaims();
  if (!claims?.claims?.sub) return null;
  const { data, error } = await cliente.schema("app").rpc("sesion");
  if (error) throw new Error(`No se pudo leer la sesión de dispositivo: ${error.message}`);
  // Una función que devuelve una fila compuesta nula llega como null o con todo en null.
  return data && data.id ? data : null;
}

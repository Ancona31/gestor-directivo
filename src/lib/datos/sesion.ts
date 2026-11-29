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

/** El jefe de servicio con su cuenta (app.jefe()): lo mínimo que las pantallas necesitan. */
export interface JefeVigente {
  id: string;
  nombre: string;
  servicioId: string;
  unidadId: string;
}

/**
 * Jefe autenticado (cuenta con login, no anónima, ligada a personal.tipo = 'jefe' activo), o
 * null. Es la misma comprobación de app.es_jefe() en la que se apoya la RLS.
 */
export async function jefeVigente(cliente: ClienteSupabase): Promise<JefeVigente | null> {
  const { data: claims } = await cliente.auth.getClaims();
  if (!claims?.claims?.sub || claims.claims.is_anonymous) return null;
  const { data, error } = await cliente.schema("app").rpc("jefe");
  if (error) throw new Error(`No se pudo leer la cuenta del jefe: ${error.message}`);
  if (!data?.id) return null;
  return {
    id: data.id,
    nombre: data.nombre_completo,
    servicioId: data.servicio_id,
    unidadId: data.unidad_id,
  };
}

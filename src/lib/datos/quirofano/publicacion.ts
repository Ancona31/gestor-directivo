/**
 * Lecturas de publicar el día (Q3A, 0931) con el cliente de la sesión. El servicio y la unidad los
 * pone la base; todo el servicio lee (jefe, suplente, médico de base, residente). Sin acceso, null.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import {
  estadoPublicacionesDeLaBase,
  type EstadoPublicaciones,
} from "@/lib/dominio/quirofano/publicacion";

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Los días publicados de un rango (≤ 62 días), con lo que cambió después de publicar. */
export async function leerPublicaciones(
  cliente: ClienteSupabase,
  desde: string,
  hasta: string,
): Promise<EstadoPublicaciones | null> {
  if (!FECHA.test(desde) || !FECHA.test(hasta)) return null;
  const { data, error } = await cliente
    .schema("app")
    .rpc("publicaciones_rango", { p_desde: desde, p_hasta: hasta });
  return error || !data ? null : estadoPublicacionesDeLaBase(data);
}

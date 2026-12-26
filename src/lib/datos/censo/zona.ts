import type { ClienteSupabase } from "@/lib/datos/cookies";

/**
 * Zona IANA de la unidad de la sesión (`app.zona_horaria_sesion()`, 0245), para lo que no lee el
 * censo (que ya la trae en `zonaHoraria`). Si no se pudo leer, lanza: con otra zona se guardaría
 * otro día.
 */
export async function leerZonaDeLaUnidad(cliente: ClienteSupabase): Promise<string> {
  const { data, error } = await cliente.schema("app").rpc("zona_horaria_sesion");
  if (error) throw error;
  return data;
}

/**
 * La lista de pendientes del servicio (p3, 0976): envoltorio de `app.pendientes_del_servicio()` con
 * la sesión de quien mira, la misma lectura para jefe, médico de base y residentes. La base toma el
 * servicio de la sesión; aquí solo se arma la llamada y se traduce el error. La usan la pantalla y el
 * papel. Nunca con la clave de servicio.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { errorCenso } from "@/lib/datos/censo/errores";
import {
  leerPendientesDeHoy as interpretar,
  type LecturaPendientesDeHoy,
} from "@/lib/dominio/pendientes-de-hoy";

export async function leerPendientesDeHoy(
  cliente: ClienteSupabase,
): Promise<LecturaPendientesDeHoy> {
  const { data, error } = await cliente.schema("app").rpc("pendientes_del_servicio");
  if (error) throw errorCenso(error);
  return interpretar(data);
}

/**
 * Pendientes de hoy (0575): envoltorio de `app.pendientes_de_hoy()` con la sesión de quien mira.
 * La base toma el servicio de la sesión; aquí solo se arma la llamada y se traduce el error. Lo
 * usan la pantalla y el papel; quien ponga tiempo real en el pase puede volver a llamarla. Nunca
 * con la clave de servicio.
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
  const { data, error } = await cliente.schema("app").rpc("pendientes_de_hoy");
  if (error) throw errorCenso(error);
  return interpretar(data);
}

/**
 * Tipo de hospital (0205): lectura de lo derivado (app.tipo_hospital_servicio) y elección
 * (app.fn_elegir_tipo_hospital, solo el jefe; la unidad sale de la sesión). Con el cliente de la
 * sesión, nunca con la clave de servicio.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { errorCenso } from "@/lib/datos/censo/errores";
import {
  leerTipoDelServicio,
  type TipoDelServicio,
  type TipoHospital,
} from "@/lib/dominio/tipo-hospital";

export async function leerTipoHospital(
  cliente: ClienteSupabase,
  servicioId: string,
): Promise<TipoDelServicio> {
  const { data, error } = await cliente
    .schema("app")
    .rpc("tipo_hospital_servicio", { p_servicio: servicioId });
  if (error) throw errorCenso(error);
  return leerTipoDelServicio(data);
}

/** null quita el tipo (deshacer). Devuelve lo derivado ya guardado. */
export async function elegirTipoHospital(
  cliente: ClienteSupabase,
  tipo: TipoHospital | null,
): Promise<TipoDelServicio> {
  const { data, error } = await cliente
    .schema("app")
    // null viaja como null (quita el tipo): los tipos generados no admiten null en el argumento.
    .rpc("fn_elegir_tipo_hospital", { p_tipo: tipo as TipoHospital });
  if (error) throw errorCenso(error);
  return leerTipoDelServicio(data);
}

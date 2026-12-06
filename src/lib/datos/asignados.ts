/**
 * Aviso de asignados (0595): envoltorio de `app.mis_asignados()` con la sesión de quien mira. La
 * base toma el servicio y la persona de la sesión; aquí solo se arma la llamada. Es la única
 * lectura de la franja, las marcas «para ti» y el aviso de lo nuevo. Nunca con la clave de servicio.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { errorCenso } from "@/lib/datos/censo/errores";
import { misAsignadosDesdeBase, type AsignadoAMi } from "@/lib/dominio/asignados";

export async function leerMisAsignados(cliente: ClienteSupabase): Promise<AsignadoAMi[]> {
  const { data, error } = await cliente.schema("app").rpc("mis_asignados");
  if (error) throw errorCenso(error);
  return misAsignadosDesdeBase(data);
}

/**
 * «Visto» (0602): el residente vio el aviso de estos pendientes. La base solo marca lo que es suyo,
 * vigente y sin ver, del servicio de la sesión; devuelve cuántos marcó.
 */
export async function marcarAsignadosVistos(
  cliente: ClienteSupabase,
  pendientes: string[],
): Promise<number> {
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_asignados_vistos", { p_pendientes: pendientes });
  if (error) throw errorCenso(error);
  return typeof data === "number" ? data : 0;
}

/**
 * Orden de las columnas del censo (0206): envoltorio de app.fn_ordenar_columnas_censo. Con el
 * cliente de la sesión: la base comprueba que sea el jefe y toma el servicio de la sesión. Nunca
 * con la clave de servicio.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { normalizarOrden, type ColumnaOrdenable } from "@/lib/dominio/censo/columnas";
import { errorCenso } from "./errores";

/** Guarda el orden (null = restablecer el de fábrica) y devuelve el vigente. */
export async function ordenarColumnasCenso(
  cliente: ClienteSupabase,
  orden: readonly ColumnaOrdenable[] | null,
): Promise<ColumnaOrdenable[]> {
  const { data, error } = await cliente
    .schema("app")
    // null viaja como null (restablecer): los tipos generados no admiten null en el argumento.
    .rpc("fn_ordenar_columnas_censo", { p_orden: (orden ? [...orden] : null) as string[] });
  if (error) throw errorCenso(error);
  return normalizarOrden(data);
}

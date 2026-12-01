/**
 * Orden de las columnas del censo (0206): envoltorio de app.fn_ordenar_columnas_censo. Con el
 * cliente de la sesión: la base comprueba que sea el jefe y toma el servicio de la sesión. Nunca
 * con la clave de servicio.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import {
  normalizarApagadas,
  normalizarOrden,
  type ColumnaOrdenable,
} from "@/lib/dominio/censo/columnas";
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

/**
 * Columnas que el jefe apaga para todo el servicio (0218): envoltorio de
 * app.fn_apagar_columnas_censo (null = las de fábrica). Devuelve las vigentes.
 */
export async function apagarColumnasCenso(
  cliente: ClienteSupabase,
  apagadas: readonly ColumnaOrdenable[] | null,
): Promise<ColumnaOrdenable[]> {
  const { data, error } = await cliente.schema("app").rpc("fn_apagar_columnas_censo", {
    p_apagadas: (apagadas ? [...apagadas] : null) as string[],
  });
  if (error) throw errorCenso(error);
  return normalizarApagadas(data);
}

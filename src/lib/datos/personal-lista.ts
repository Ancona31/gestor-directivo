import type { ClienteSupabase } from "./cookies";

/**
 * Lecturas de la lista de personal del servicio de la sesión (vista personal_lista: la base decide
 * el servicio; quien se dio de baja ya no aparece). Sin Next.
 */

/** La lista para elegir nombre en un dispositivo compartido, por nombre. Lanza si no se puede leer. */
export async function leerListaDePersonal(cliente: ClienteSupabase) {
  const { data, error } = await cliente
    .from("personal_lista")
    .select("id, nombre_completo, tipo, grado, guardia")
    .order("nombre_completo");
  if (error) throw new Error(`No se pudo leer la lista de personal: ${error.message}`);
  return data ?? [];
}

/** El nombre de una persona en la lista; null si no está (o no se pudo leer). */
export async function leerNombreEnLista(
  cliente: ClienteSupabase,
  personalId: string,
): Promise<string | null> {
  const { data } = await cliente
    .from("personal_lista")
    .select("nombre_completo")
    .eq("id", personalId)
    .maybeSingle();
  return data?.nombre_completo ?? null;
}

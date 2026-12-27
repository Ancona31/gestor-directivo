import { detalleResidente } from "@/lib/dominio/guardias";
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

/**
 * «R2 · Guardia A» de cada residente del servicio, para acompañar su nombre donde se dice quién ingresó, pidió o cerró
 * algo. Quien ya terminó su rotación no sale en la lista: lleva su última guardia. Lanza si no se puede leer.
 */
export async function leerDetallesDeResidentes(
  cliente: ClienteSupabase,
): Promise<Record<string, string>> {
  const [lista, residentes] = await Promise.all([
    cliente.from("personal_lista").select("id, grado, guardia").eq("tipo", "residente"),
    cliente.from("residentes").select("personal_id, grado"),
  ]);
  const falla = lista.error ?? residentes.error;
  if (falla) throw new Error(falla.message);
  const guardia = new Map((lista.data ?? []).map((p) => [p.id, p.guardia]));
  const faltan = (residentes.data ?? []).map((r) => r.personal_id).filter((id) => !guardia.has(id));
  if (faltan.length) {
    const { data, error } = await cliente
      .from("guardia_asignaciones")
      .select("residente_id, guardias (nombre)")
      .in("residente_id", faltan)
      .is("anulado_en", null)
      .order("desde");
    if (error) throw new Error(error.message);
    for (const a of data ?? []) guardia.set(a.residente_id, a.guardias?.nombre ?? null);
  }
  const detalles: Record<string, string> = {};
  for (const r of residentes.data ?? []) {
    const d = detalleResidente(r.grado, guardia.get(r.personal_id) ?? null);
    if (d) detalles[r.personal_id] = d;
  }
  return detalles;
}

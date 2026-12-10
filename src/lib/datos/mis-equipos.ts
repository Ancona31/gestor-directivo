import { describirMiEquipo, type MiEquipo } from "@/lib/acceso/mis-equipos";
import type { ClienteSupabase } from "./cookies";

/**
 * Los equipos abiertos de la persona de la sesión (app.mis_equipos, 0806), ya nombrados como en la
 * maqueta («iPhone», «Desde el 15 nov · usado ayer»). Sin sesión personal desbloqueada: vacío. La
 * base decide de quién y de qué servicio son; aquí no se pasa ningún id.
 */
export async function leerMisEquipos(cliente: ClienteSupabase): Promise<MiEquipo[]> {
  const { data, error } = await cliente.schema("app").rpc("mis_equipos");
  if (error || !data) return [];
  return data.map(describirMiEquipo);
}

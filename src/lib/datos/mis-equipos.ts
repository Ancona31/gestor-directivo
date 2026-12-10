import {
  describirMiEquipo,
  MAXIMO_EQUIPOS_DE_FABRICA,
  type MiEquipo,
} from "@/lib/acceso/mis-equipos";
import type { ClienteSupabase } from "./cookies";

export interface MisEquipos {
  equipos: MiEquipo[];
  /** Cuántos puede tener recordados: el parámetro `dispositivos_por_persona` de su servicio (0814). */
  maximo: number;
}

/**
 * Los equipos abiertos de la persona de la sesión (app.mis_equipos, 0806 y 0814), ya nombrados como
 * en la maqueta («iPhone», «Desde el 15 nov · usado ayer»), y su tope. Sin sesión personal
 * desbloqueada: vacío y el tope de fábrica. La base decide de quién y de qué servicio son; aquí no
 * se pasa ningún id.
 */
export async function leerMisEquipos(cliente: ClienteSupabase): Promise<MisEquipos> {
  const { data, error } = await cliente.schema("app").rpc("mis_equipos");
  if (error || !data) return { equipos: [], maximo: MAXIMO_EQUIPOS_DE_FABRICA };
  return {
    equipos: data.map(describirMiEquipo),
    maximo: data[0]?.maximo ?? MAXIMO_EQUIPOS_DE_FABRICA,
  };
}

/**
 * Cuáles de esas programaciones ya vio su paciente desde Atención a pacientes, en UNA lectura (1456). La base solo
 * contesta las del propio servicio y con la fecha y la hora que tienen ahora (1472): al moverlas, deja de contarlas.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";

export type VistaPorProgramacion = (programacionId: string) => string | undefined;

/** Si no se pudo leer, no sale ningún ojito: lo demás sigue. */
export async function leerFechasVistas(
  cliente: ClienteSupabase,
  programaciones: string[],
): Promise<VistaPorProgramacion> {
  if (!programaciones.length) return () => undefined;
  try {
    const { data } = await cliente
      .schema("app")
      .rpc("fechas_vistas", { p_programaciones: programaciones });
    const vistas = new Map((data ?? []).map((v) => [v.programacion_id, v.vista_en]));
    return (id) => vistas.get(id);
  } catch {
    return () => undefined;
  }
}

/**
 * Las alergias de los pacientes de esas programaciones, todas en UNA lectura (ni una por tarjeta), con el
 * cliente de la sesión. La RLS solo deja ver las del propio servicio a quien ya ve a sus pacientes: la que
 * no vuelve no se enseña. Si la lectura falla, se dice; nunca se da por que no tiene.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { alergiasDe, type AlergiasQx } from "@/lib/dominio/quirofano/alergias";

export type AlergiasPorProgramacion = (programacionId: string) => AlergiasQx | undefined;

export async function leerAlergias(
  cliente: ClienteSupabase,
  programaciones: string[],
): Promise<AlergiasPorProgramacion> {
  if (!programaciones.length) return () => undefined;
  try {
    const { data } = await cliente
      .from("programaciones_quirofano")
      .select(
        "id, cirugias!programaciones_quirofano_cirugia_id_servicio_id_fkey(estancia_id, pacientes(alergias, sin_alergias_conocidas))",
      )
      .in("id", programaciones);
    if (!data) return () => "no_leido";
    const leidas = new Map(
      data.map((p) => [
        p.id,
        alergiasDe({ internado: !!p.cirugias?.estancia_id, paciente: p.cirugias?.pacientes }),
      ]),
    );
    return (id) => leidas.get(id);
  } catch {
    return () => "no_leido";
  }
}

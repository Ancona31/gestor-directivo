/**
 * Las alergias de los pacientes de esas programaciones, todas en UNA lectura (ni una por tarjeta), con el
 * cliente de la sesión. La RLS solo deja ver las del propio servicio a quien ya ve a sus pacientes. Si la
 * lectura falla o llega a medias, se dice; nunca se da por que no tiene.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { alergiasDe, type AlergiasQx } from "@/lib/dominio/quirofano/alergias";

export type AlergiasPorProgramacion = (programacionId: string) => AlergiasQx | undefined;

/** Si su pregunta de alergias sigue abierta en Piso; sin valor: no se pudo leer. */
export const hayAbierta = (e: { pendientes: unknown[] } | null | undefined): boolean | undefined =>
  e ? e.pendientes.length > 0 : undefined;

/** `conAjenas`: la lista trae también las de otros servicios; la que no vuelve no se enseña. */
export async function leerAlergias(
  cliente: ClienteSupabase,
  programaciones: string[],
  { conAjenas = false } = {},
): Promise<AlergiasPorProgramacion> {
  if (!programaciones.length) return () => undefined;
  try {
    const { data } = await cliente
      .from("programaciones_quirofano")
      .select(
        "id, cirugias!programaciones_quirofano_cirugia_id_servicio_id_fkey(estancia_id, pacientes(alergias, sin_alergias_conocidas), estancias!cirugias_estancia_id_paciente_id_servicio_id_fkey(pendientes!pendientes_estancia_id_servicio_id_fkey(id)))",
      )
      .eq("cirugias.estancias.pendientes.tipo", "preguntar_alergias")
      .eq("cirugias.estancias.pendientes.estado", "abierto")
      .in("id", programaciones);
    if (!data) return () => "no_leido";
    const leidas = new Map(
      data.map((p) => [
        p.id,
        alergiasDe({
          internado: !!p.cirugias?.estancia_id,
          preguntaAbierta: hayAbierta(p.cirugias?.estancias),
          paciente: p.cirugias?.pacientes,
        }),
      ]),
    );
    return (id) => (leidas.has(id) ? leidas.get(id) : conAjenas ? undefined : "no_leido");
  } catch {
    return () => "no_leido";
  }
}

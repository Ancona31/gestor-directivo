/**
 * Las alergias de los pacientes de esas programaciones, todas en UNA lectura (ni una por tarjeta), con el
 * cliente de la sesión. La RLS solo deja ver las del propio servicio a quien ya ve a sus pacientes. Si la
 * lectura falla o llega a medias, se dice; nunca se da por que no tiene.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { alergiasDe, type AlergiasQx } from "@/lib/dominio/quirofano/alergias";

export type AlergiasPorProgramacion = (programacionId: string) => AlergiasQx | undefined;

/** El paciente con sus internamientos y la pregunta de alergias de cada uno, para `alergiasDe`. */
export const PACIENTE_CON_ALERGIAS =
  "pacientes(alergias, sin_alergias_conocidas, unidades!pacientes_unidad_id_fkey(zona_horaria), estancias!estancias_paciente_id_unidad_id_fkey(id, creado_en, egreso_en, invalidada_en, pendientes!pendientes_estancia_id_servicio_id_fkey(estado, cerrado_en)))" as const;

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
        `id, cirugias!programaciones_quirofano_cirugia_id_servicio_id_fkey(estado, estancia_id, ${PACIENTE_CON_ALERGIAS})`,
      )
      .eq("cirugias.pacientes.estancias.pendientes.tipo", "preguntar_alergias")
      .in("id", programaciones);
    if (!data) return () => "no_leido";
    const leidas = new Map(
      data.map((p) => [
        p.id,
        alergiasDe({
          paciente: p.cirugias?.pacientes,
          operadaEn: p.cirugias?.estado === "realizada" ? p.cirugias.estancia_id : null,
        }),
      ]),
    );
    return (id) => (leidas.has(id) ? leidas.get(id) : conAjenas ? undefined : "no_leido");
  } catch {
    return () => "no_leido";
  }
}

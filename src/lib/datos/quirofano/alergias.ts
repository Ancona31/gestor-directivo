/**
 * Las alergias de los pacientes de esas programaciones, todas en UNA lectura (ni una por tarjeta), con el
 * cliente de la sesión: la RLS deja ver solo las del propio servicio. Lo que no vuelve queda como «no se
 * pudo leer», nunca como que no tiene.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { alergiasDe, type AlergiasQx } from "@/lib/dominio/quirofano/alergias";

export async function leerAlergias(
  cliente: ClienteSupabase,
  programaciones: string[],
): Promise<(programacionId: string) => AlergiasQx> {
  const leidas = new Map<string, AlergiasQx>();
  if (programaciones.length) {
    try {
      const { data } = await cliente
        .from("programaciones_quirofano")
        .select(
          "id, cirugias!programaciones_quirofano_cirugia_id_servicio_id_fkey(estancia_id, pacientes(alergias, sin_alergias_conocidas))",
        )
        .in("id", programaciones);
      for (const p of data ?? [])
        if (p.cirugias)
          leidas.set(
            p.id,
            alergiasDe({ internado: !!p.cirugias.estancia_id, paciente: p.cirugias.pacientes }),
          );
    } catch {
      /* Sin respuesta: todas quedan como no leídas. */
    }
  }
  // «Sin preguntar» es null: solo lo que falta es «no se pudo leer».
  return (id) => (leidas.has(id) ? leidas.get(id)! : "no_leido");
}

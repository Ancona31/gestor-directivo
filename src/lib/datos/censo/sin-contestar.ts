/**
 * Crónicas o anticoagulante cuya pregunta se cerró con «No aplica» o se anuló (app.antecedentes_sin_contestar, 1410):
 * nadie las contestó y la pantalla no las da por «Ninguna» ni «No toma». Lectura pequeña aparte, junto al censo.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { PREGUNTAS_ANTECEDENTE, type PreguntaAntecedente } from "@/lib/dominio/censo";

/** Por estancia. null: no se pudo leer; entonces lo vacío se enseña sin contestar, nunca como un «no». */
export type SinContestar = ReadonlyMap<string, readonly PreguntaAntecedente[]> | null;

export async function leerAntecedentesSinContestar(
  cliente: ClienteSupabase,
): Promise<SinContestar> {
  try {
    const { data, error } = await cliente.schema("app").rpc("antecedentes_sin_contestar");
    if (error || !data || typeof data !== "object" || Array.isArray(data)) return null;
    return new Map(
      Object.entries(data).map(([estancia, lista]) => [
        estancia,
        PREGUNTAS_ANTECEDENTE.filter((q) => Array.isArray(lista) && lista.includes(q)),
      ]),
    );
  } catch {
    return null;
  }
}

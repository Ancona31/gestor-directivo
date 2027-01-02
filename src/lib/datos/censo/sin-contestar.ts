/**
 * Crónicas o anticoagulante que nadie ha contestado: su pregunta sigue abierta, se cerró con «No aplica» o se anuló
 * (app.antecedentes_sin_contestar, 1345). La pantalla no las da por «Ninguna» ni «No toma». Lectura pequeña aparte, junto
 * al censo; por eso trae también las abiertas: el censo pudo leerse un instante antes, con la pregunta contestada.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { PREGUNTAS_ANTECEDENTE, type PreguntaAntecedente } from "@/lib/dominio/censo";

/** Por estancia. null: no se pudo leer; entonces lo vacío se enseña sin contestar, nunca como un «no». */
export type SinContestar = ReadonlyMap<string, readonly PreguntaAntecedente[]> | null;

export function sinContestarDesdeBase(data: unknown): SinContestar {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  return new Map(
    Object.entries(data).map(([estancia, lista]) => [
      estancia,
      PREGUNTAS_ANTECEDENTE.filter((q) => Array.isArray(lista) && lista.includes(q)),
    ]),
  );
}

export async function leerAntecedentesSinContestar(
  cliente: ClienteSupabase,
): Promise<SinContestar> {
  try {
    const { data, error } = await cliente.schema("app").rpc("antecedentes_sin_contestar");
    return error ? null : sinContestarDesdeBase(data);
  } catch {
    return null;
  }
}

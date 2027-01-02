import type { ClienteSupabase } from "@/lib/datos/cookies";
import { esUuid } from "@/lib/archivos/ids";
import { errorCenso } from "./errores";
import { leerPorPartes, leerPrioritarios } from "./lectura";
import { MAXIMO_RENGLONES, type RenglonesDelCenso } from "./renglones";

/**
 * Solo esos pacientes del servicio de la sesión, con lo que hace falta para juntarlos con los demás
 * (`juntarCenso`). null: esta vez hay que leer la página, porque hay un aviso del jefe por enseñar, que viene con ella,
 * o porque la lista no vale.
 */
export async function leerRenglonesDelCenso(
  cliente: ClienteSupabase,
  ahora: Date,
  estancias: unknown,
): Promise<RenglonesDelCenso | null> {
  if (!Array.isArray(estancias) || !estancias.length || estancias.length > MAXIMO_RENGLONES)
    return null;
  if (!estancias.every((e): e is string => typeof e === "string" && esUuid(e))) return null;
  const prioritarios = leerPrioritarios(cliente);
  const [partes, orden, { avisos }] = await Promise.all([
    leerPorPartes(cliente, ahora, { prioritarios }, estancias),
    leerOrden(cliente),
    prioritarios,
  ]);
  return avisos.length ? null : { ...partes, orden };
}

async function leerOrden(cliente: ClienteSupabase): Promise<string[]> {
  const { data, error } = await cliente.schema("app").rpc("orden_del_censo");
  if (error) throw errorCenso(error);
  return data ?? [];
}

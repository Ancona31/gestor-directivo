import type { ClienteSupabase } from "@/lib/datos/cookies";
import { esUuid } from "@/lib/archivos/ids";
import type { LecturaPrioritarios } from "@/lib/dominio/prioritarios";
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
  prioritarios = leerPrioritarios(cliente),
): Promise<RenglonesDelCenso | null> {
  if (!Array.isArray(estancias) || !estancias.length || estancias.length > MAXIMO_RENGLONES)
    return null;
  if (!estancias.every((e): e is string => typeof e === "string" && esUuid(e))) return null;
  const [partes, orden, { avisos }] = await Promise.all([
    leerPorPartes(cliente, ahora, { prioritarios }, estancias),
    leerOrden(cliente),
    prioritarios,
  ]);
  return avisos.length ? null : { ...partes, orden };
}

/** Unos renglones del censo y lo demás de la pantalla que los enseña. */
export interface PorPaciente<R> {
  renglones: RenglonesDelCenso;
  resto: R;
}

/** Lo que lee una pantalla del piso cuando solo cambiaron esos pacientes. */
export async function leerPorPaciente<R>(
  cliente: ClienteSupabase,
  estancias: unknown,
  leerResto: (prioritarios: Promise<LecturaPrioritarios>) => Promise<R>,
): Promise<PorPaciente<R> | null> {
  const prioritarios = leerPrioritarios(cliente);
  const [renglones, resto] = await Promise.all([
    leerRenglonesDelCenso(cliente, new Date(), estancias, prioritarios),
    leerResto(prioritarios),
  ]);
  return renglones && { renglones, resto };
}

async function leerOrden(cliente: ClienteSupabase): Promise<string[]> {
  const { data, error } = await cliente.schema("app").rpc("orden_del_censo");
  if (error) throw errorCenso(error);
  return data ?? [];
}

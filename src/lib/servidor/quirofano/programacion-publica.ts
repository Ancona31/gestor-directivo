import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { ProgramacionPublica } from "@/lib/dominio/quirofano/acta-colegiada";
import {
  enlaceDelModerador,
  leerProgramacionPublica as leerConToken,
  type ResultadoEnlace,
} from "@/lib/servidor/privilegiado/enlace-colegiada";

/**
 * Puerta de las pantallas al enlace público de la colegiada (E4C). Lo privilegiado vive en
 * privilegiado/enlace-colegiada.ts: allí se valida primero (la forma del token, o la sesión del
 * moderador) y solo entonces actúa la clave.
 */

/** Lo que ve quien abre `/programacion/<token>` (sin sesión). */
export async function programacionDelEnlace(
  token: string,
  ip: string | null,
): Promise<ProgramacionPublica> {
  return leerConToken(token, ip);
}

/** El enlace de una colegiada como lo ve su moderador (a los demás: sin permiso). */
export async function enlaceDeLaColegiada(
  cliente: ClienteSupabase,
  cicloId: string,
  origen: string,
): Promise<ResultadoEnlace> {
  return enlaceDelModerador(cliente, cicloId, "leer", origen);
}

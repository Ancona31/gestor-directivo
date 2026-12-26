import type { ClienteSupabase } from "@/lib/datos/cookies";
import { DATOS, esId } from "@/lib/datos/quirofano/mesa/comun";
import type { ProgramacionPublica } from "@/lib/dominio/quirofano/acta-colegiada";
import {
  ACCIONES_ENLACE_DIA,
  type AccionEnlaceDia,
  type EnlaceDia,
  type EnlaceVisto,
  type ProgramacionDelDia,
} from "@/lib/dominio/quirofano/mesa/enlace-dia";
import type { ResultadoMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import {
  enlaceDelModerador,
  leerProgramacionPublica as leerConToken,
  type ResultadoEnlace,
} from "@/lib/servidor/privilegiado/enlace-colegiada";
import {
  enlaceDelDia,
  huellaDelDia,
  leerProgramacionDelDia,
  logoDelDia,
} from "@/lib/servidor/privilegiado/enlace-del-dia";

/**
 * Puerta de las pantallas a los enlaces públicos: el de la colegiada (E4C) y el de la programación (1394). Lo privilegiado
 * vive en privilegiado/enlace-colegiada.ts y privilegiado/enlace-del-dia.ts: allí se valida primero (la forma del token, o la sesión del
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

/** Lo que ve quien abre `/dia/<token>`: lo último liberado (1394), sin sesión. */
export async function programacionDelDiaDelEnlace(
  token: string,
  ip: string | null,
): Promise<ProgramacionDelDia> {
  return leerProgramacionDelDia(token, ip);
}

/** ¿Sigue abriendo `/dia/<token>`, y con qué huella? Null: ya no. */
export async function huellaDelDiaDelEnlace(
  token: string,
  ip: string | null,
): Promise<string | null> {
  return huellaDelDia(token, ip);
}

/** El logo del hospital mientras `/dia/<token>` abre; null: sin logo. */
export async function logoDelEnlace(token: string, ip: string | null): Promise<ArrayBuffer | null> {
  return logoDelDia(token, ip);
}

/** La dirección de siempre para su moderador: la comparte, la enciende, la cambia o la apaga. */
export async function enlaceDelDiaDelModerador(
  cliente: ClienteSupabase,
  d: { accion: AccionEnlaceDia; visto?: EnlaceVisto | null },
  origen: string,
): Promise<ResultadoMesa<{ enlace: EnlaceDia }>> {
  if (!ACCIONES_ENLACE_DIA.includes(d?.accion)) return DATOS;
  if (d.visto && !(esId(d.visto.id) && Number.isInteger(d.visto.movimiento))) return DATOS;
  return enlaceDelDia(cliente, { accion: d.accion, visto: d.visto ?? null }, origen);
}

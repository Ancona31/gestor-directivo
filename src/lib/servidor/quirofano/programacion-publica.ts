import type { ClienteSupabase } from "@/lib/datos/cookies";
import { DATOS, esFecha, esId } from "@/lib/datos/quirofano/mesa/comun";
import type { ProgramacionPublica } from "@/lib/dominio/quirofano/acta-colegiada";
import {
  ACCIONES_ENLACE_DIA,
  type AccionEnlaceDia,
  type EnlaceDia,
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
} from "@/lib/servidor/privilegiado/enlace-del-dia";

/**
 * Puerta de las pantallas a los enlaces públicos: el de la colegiada (E4C) y el del día (1334). Lo privilegiado vive en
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

/** Lo que ve quien abre `/dia/<token>`: la programación oficial del día (1334), sin sesión. */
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

/** El enlace del día para su moderador: lo comparte, lo enciende, lo cambia o lo apaga. */
export async function enlaceDelDiaDelModerador(
  cliente: ClienteSupabase,
  d: { accion: AccionEnlaceDia; dia: string; visto?: string | null },
  origen: string,
): Promise<ResultadoMesa<{ enlace: EnlaceDia }>> {
  if (!ACCIONES_ENLACE_DIA.includes(d?.accion) || !esFecha(d.dia) || (d.visto && !esId(d.visto)))
    return DATOS;
  return enlaceDelDia(cliente, { ...d, visto: d.visto ?? null }, origen);
}

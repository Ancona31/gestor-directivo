import type { ClienteSupabase } from "@/lib/datos/cookies";
import { DATOS, esId } from "@/lib/datos/quirofano/mesa/comun";
import type { ProgramacionPublica } from "@/lib/dominio/quirofano/acta-colegiada";
import {
  ACCIONES_ENLACE_DIA,
  type AccionEnlaceDia,
  type EnlaceDia,
  type EnlaceVisto,
  type ProgramacionDelDia,
  type QueEnlace,
} from "@/lib/dominio/quirofano/mesa/enlace-dia";
import type { ResultadoMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import {
  huellaDeLaColegiada,
  leerProgramacionPublica as leerConToken,
} from "@/lib/servidor/privilegiado/enlace-colegiada";
import {
  enlaceDelDia,
  huellaDelDia,
  leerProgramacionDelDia,
  logoDelDia,
} from "@/lib/servidor/privilegiado/enlace-del-dia";

/**
 * Puerta de las pantallas a los enlaces públicos: el de la colegiada (1489) y el de la programación (1394). Lo privilegiado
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

/** ¿Sigue abriendo `/programacion/<token>`, y con qué huella? Null: ya no. */
export async function huellaDelEnlace(token: string, ip: string | null): Promise<string | null> {
  return huellaDeLaColegiada(token, ip);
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

/** Una de las direcciones de siempre para su moderador: la mira, la comparte, la enciende, la cambia o la apaga. */
export async function enlaceDelDiaDelModerador(
  cliente: ClienteSupabase,
  d: { accion: AccionEnlaceDia; visto?: EnlaceVisto | null; que?: QueEnlace },
  origen: string,
): Promise<ResultadoMesa<{ enlace: EnlaceDia }>> {
  const que = d?.que ?? "programacion";
  if (!ACCIONES_ENLACE_DIA.includes(d?.accion)) return DATOS;
  if (que !== "programacion" && que !== "colegiada") return DATOS;
  if (d.visto && !(esId(d.visto.id) && Number.isInteger(d.visto.movimiento))) return DATOS;
  return enlaceDelDia(cliente, { que, accion: d.accion, visto: d.visto ?? null }, origen);
}

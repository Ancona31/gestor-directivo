import type { TipoCodigo } from "@/lib/acceso/codigos";
import { comprobar, SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { esModerador } from "@/lib/datos/acceso";
import { codigosNuevos, esFaltaDePimienta, SIN_CLAVE } from "./pimienta";

/**
 * Códigos de un solo uso que da el moderador de la colegiada (0810; plan técnico de Acceso §8): el
 * de alta (7 días; también en el alta en bloque) y el de PIN olvidado (10 minutos; desde 0816 los
 * dos son de 4 números y `tipo` ya no cambia el código: se conserva por el contrato con Quirófano), con la huella del moderador confirmada hace menos de 5 min). Como los de la
 * jefatura (pimienta.ts::codigosParaJefatura): sin ids libres, PRIMERO comprueba que la sesión es
 * la de un moderador vigente (app.es_moderador(), con su segundo factor) y solo entonces genera
 * los códigos y sus huellas con la pimienta. La base nunca ve un código en claro y vuelve a
 * comprobar al moderador, a cada persona (de SU colegiada) y la huella reciente.
 */
export interface CodigoGenerado {
  codigo: string;
  /** bytea para PostgREST («\\x…»): fn_nuevo_codigo_alta y fn_dar_codigo_pin. */
  huella: string;
  /** 64 hex, sin versión: el campo «huella» de fn_alta_colegiada_en_bloque (contrato). */
  huellaHex: string;
  /** Versión de la pimienta (app.version_de_codigos_nuevos tras el alta en bloque). */
  version: number;
}

/**
 * Null si quien llama no modera ahora (o se pidió un número fuera de 1–200); SIN_CLAVE si la
 * pimienta del servidor no sirve; SIN_COMPROBAR si no se pudo leer si modera.
 */
export async function comprobarCodigosParaModerador(
  cliente: ClienteSupabase,
  tipo: TipoCodigo,
  cuantos = 1,
): Promise<CodigoGenerado[] | null | typeof SIN_CLAVE | typeof SIN_COMPROBAR> {
  if (tipo !== "alta" && tipo !== "pin") return null;
  if (!Number.isInteger(cuantos) || cuantos < 1 || cuantos > 200) return null;
  const modera = await comprobar(esModerador(cliente));
  if (modera === SIN_COMPROBAR) return modera;
  if (!modera) return null;
  try {
    return codigosNuevos(cuantos);
  } catch (e) {
    if (esFaltaDePimienta(e)) return SIN_CLAVE;
    throw e;
  }
}

/**
 * Como `comprobarCodigosParaModerador`, para quien aún no distingue «no se pudo leer» de «no modera»
 * (null).
 */
export async function codigosParaModerador(
  cliente: ClienteSupabase,
  tipo: TipoCodigo,
  cuantos = 1,
): Promise<CodigoGenerado[] | null | typeof SIN_CLAVE> {
  const codigos = await comprobarCodigosParaModerador(cliente, tipo, cuantos);
  return codigos === SIN_COMPROBAR ? null : codigos;
}

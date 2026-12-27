/**
 * Lo que la SESIÓN del moderador le pide a la base sobre la dirección pública de la programación (1394).
 * Lo usa privilegiado/enlace-del-dia.ts: la base comprueba que modera y toma la unidad de su sesión.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { AccionEnlaceDia, EnlaceVisto } from "@/lib/dominio/quirofano/mesa/enlace-dia";

/**
 * Compartir (el que hay, como esté; si nunca hubo, nace), encender el mismo, cambiarlo por otro o apagarlo.
 * `visto`: el enlace que se tenía a la vista, con su movimiento; si ya no es ese, no se toca nada y
 * contesta el de ahora.
 */
export function enlaceDelDiaEnLaBase(
  cliente: ClienteSupabase,
  accion: AccionEnlaceDia,
  visto: EnlaceVisto | null,
  nuevo?: { id: string; hash: string; version: number },
) {
  return cliente.schema("app").rpc("fn_programacion_enlace", {
    p_accion: accion,
    ...(visto ? { p_visto: visto.id, p_movimiento: visto.movimiento } : {}),
    ...(nuevo ? { p_id: nuevo.id, p_hash: nuevo.hash, p_version: nuevo.version } : {}),
  });
}

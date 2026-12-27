/**
 * Lo que la SESIÓN del moderador le pide a la base sobre las direcciones públicas fijas (1394 y 1489).
 * Lo usa privilegiado/enlace-del-dia.ts: la base comprueba que modera y toma la unidad de su sesión.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type {
  AccionEnlaceDia,
  EnlaceVisto,
  QueEnlace,
} from "@/lib/dominio/quirofano/mesa/enlace-dia";

export interface EnlaceNuevo {
  id: string;
  hash: string;
  version: number;
}

/**
 * Compartir (el que hay, como esté; si nunca hubo, nace), encender el mismo, cambiarlo por otro o apagarlo.
 * `visto`: el enlace que se tenía a la vista, con su movimiento; si ya no es ese, no se toca nada y
 * contesta el de ahora. «al_cerrar»: nace solo si nunca hubo; apagado sigue apagado.
 */
export function enlaceDelDiaEnLaBase(
  cliente: ClienteSupabase,
  que: QueEnlace,
  accion: AccionEnlaceDia | "al_cerrar",
  visto: EnlaceVisto | null,
  nuevo?: EnlaceNuevo,
) {
  return cliente.schema("app").rpc("fn_programacion_enlace", {
    p_accion: accion,
    p_que: que,
    ...(visto ? { p_visto: visto.id, p_movimiento: visto.movimiento } : {}),
    ...(nuevo ? { p_id: nuevo.id, p_hash: nuevo.hash, p_version: nuevo.version } : {}),
  });
}

/**
 * Lo que la SESIÓN del moderador le pide a la base sobre el enlace público de la oficial del día (1319).
 * Lo usa privilegiado/enlace-del-dia.ts: la base comprueba que modera y toma la unidad de su sesión.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { AccionEnlaceDia } from "@/lib/dominio/quirofano/mesa/enlace-dia";

/**
 * Compartir (el vigente; si nunca hubo, nace), encender, cambiar o apagar. `visto`: el enlace que se
 * tenía a la vista; si ya es otro, «cambiar» y «apagar» no tocan nada y contestan el de ahora.
 */
export function enlaceDelDiaEnLaBase(
  cliente: ClienteSupabase,
  accion: AccionEnlaceDia,
  dia: string,
  visto: string | null,
  nuevo?: { id: string; hash: string; version: number },
) {
  return cliente.schema("app").rpc("fn_oficial_enlace", {
    p_accion: accion,
    p_dia: dia,
    ...(visto ? { p_visto: visto } : {}),
    ...(nuevo ? { p_id: nuevo.id, p_hash: nuevo.hash, p_version: nuevo.version } : {}),
  });
}

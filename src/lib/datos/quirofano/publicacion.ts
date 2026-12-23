/**
 * Lecturas de publicar el día (Q3A, 0931) con el cliente de la sesión. El servicio y la unidad los
 * pone la base; todo el servicio lee (jefe, suplente, médico de base, residente). Sin acceso, null.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import {
  estadoPublicacionesDeLaBase,
  type EstadoPublicaciones,
} from "@/lib/dominio/quirofano/publicacion";

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Los días publicados de un rango (≤ 62 días), con lo que cambió después de publicar. */
export async function leerPublicaciones(
  cliente: ClienteSupabase,
  desde: string,
  hasta: string,
): Promise<EstadoPublicaciones | null> {
  if (!FECHA.test(desde) || !FECHA.test(hasta)) return null;
  const { data, error } = await cliente
    .schema("app")
    .rpc("publicaciones_rango", { p_desde: desde, p_hasta: hasta });
  return error || !data ? null : estadoPublicacionesDeLaBase(data);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * De las cirugías que se ven (`cirugia_id`), las que ya tienen su hoja quirúrgica impresa alguna vez
 * (`impresos_quirofano`, 0930): en su detalle el botón dice «Reimprimir hoja»; si no, «Imprimir hoja»
 * (0972: la primera también la imprime cualquiera del servicio). RLS deja ver solo lo del servicio
 * de la sesión; si algo falla, ninguna (el botón dice «Imprimir hoja»: la base decide igual).
 */
export async function leerHojasImpresas(
  cliente: ClienteSupabase,
  cirugias: readonly string[],
): Promise<Set<string>> {
  const ids = [...new Set(cirugias.filter((c) => UUID.test(c)))];
  const impresas = new Set<string>();
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await cliente
      .from("impresos_quirofano")
      .select("cirugia_id")
      .eq("tipo", "hoja_quirurgica")
      .in("cirugia_id", ids.slice(i, i + 100));
    if (error) return new Set();
    for (const x of data ?? []) if (x.cirugia_id) impresas.add(x.cirugia_id);
  }
  return impresas;
}

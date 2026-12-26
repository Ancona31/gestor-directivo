/**
 * Espera de cama (0193, 0410): envoltorios de app.fn_espera_cama (dónde espera y desde cuándo) y
 * app.fn_configurar_alerta_espera_cama (umbral del jefe). Con el cliente de la sesión de quien
 * captura: la base valida servicio, rol y reglas. Nunca con la clave de servicio.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { Json } from "@/tipos/bd";
import type { EsperaCama, EsperaVista, LugarEspera } from "@/lib/dominio/censo";
import { conUnReintento } from "@/lib/datos/errores";
import { errorCenso } from "./errores";

/**
 * Dónde espera (`lugar`; sin él, el mismo) con su `detalle` (vacío = sin detalle; en «otro», el
 * lugar escrito) y, si se da, desde cuándo (no futura, no de hace más de 72 h): la llegada, o la
 * hora del cambio si cambia de lugar (la base abre un tramo nuevo; 0410).
 * `aproximada`: no se sabe cuándo llegó; la base la cuenta desde el ingreso y la marca (0195).
 */
export async function fijarEsperaCama(
  cliente: ClienteSupabase,
  estanciaId: string,
  d: {
    lugar?: LugarEspera;
    detalle?: string;
    desde?: string;
    aproximada?: boolean;
    /** Como se veía al abrir: lo que no se tocó se queda como está ahora (1431). */
    visto?: EsperaVista;
    clave?: string;
  },
): Promise<EsperaCama> {
  const { data, error } = await conUnReintento(() =>
    cliente.schema("app").rpc("fn_espera_cama", {
      p_estancia: estanciaId,
      ...(d.lugar ? { p_lugar: d.lugar } : {}),
      ...(d.detalle ? { p_detalle: d.detalle } : {}),
      ...(d.desde ? { p_desde: d.desde } : {}),
      ...(d.aproximada && !d.desde ? { p_aproximada: true } : {}),
      ...(d.visto ? { p_visto: d.visto as unknown as Json } : {}),
      ...(d.clave ? { p_clave: d.clave } : {}),
    }),
  );
  if (error) throw errorCenso(error);
  return data as unknown as EsperaCama;
}

/** Solo el jefe: horas esperando cama a partir de las cuales se resalta (1 a 72). */
export async function configurarAlertaEsperaCama(
  cliente: ClienteSupabase,
  horas: number,
): Promise<number> {
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_configurar_alerta_espera_cama", { p_horas: horas });
  if (error) throw errorCenso(error);
  return Number(data);
}

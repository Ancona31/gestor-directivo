/**
 * Tipo de hospital (0205): lectura de lo derivado (app.tipo_hospital_servicio) y elección
 * (app.fn_elegir_tipo_hospital, solo el jefe; la unidad sale de la sesión). Con el cliente de la
 * sesión, nunca con la clave de servicio.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { errorCenso } from "@/lib/datos/censo/errores";
import { bien, mal, malPorChoque, type Salida } from "@/lib/datos/jefatura/comun";
import type { TipoHospitalVisto } from "@/lib/acceso/guardado-datos";
import type { Proteccion } from "@/lib/dominio/guardado-personas";
import {
  leerTipoDelServicio,
  type TipoDelServicio,
  type TipoHospital,
} from "@/lib/dominio/tipo-hospital";

/** Lo derivado del tipo y la espera de cama a mano que se retiró al elegirlo. */
export type TipoElegido = TipoDelServicio & { esperaAntes: number | null };

export async function leerTipoHospital(
  cliente: ClienteSupabase,
  servicioId: string,
): Promise<TipoDelServicio> {
  const { data, error } = await cliente
    .schema("app")
    .rpc("tipo_hospital_servicio", { p_servicio: servicioId });
  if (error) throw errorCenso(error);
  return leerTipoDelServicio(data);
}

/**
 * null quita el tipo (deshacer). Elegirlo retira la espera de cama ajustada a mano: devuelve lo
 * derivado ya guardado y cuál era, y `espera` la vuelve a poner («Deshacer»).
 */
export async function elegirTipoHospital(
  cliente: ClienteSupabase,
  tipo: TipoHospital | null,
  p?: Proteccion<TipoHospitalVisto> & { espera?: number | null },
): Promise<Salida<TipoElegido>> {
  const { data, error } = await cliente.schema("app").rpc("fn_elegir_tipo_hospital", {
    // null viaja como null (quita el tipo): los tipos generados no admiten null en el argumento.
    p_tipo: tipo as TipoHospital,
    p_visto: p?.visto,
    p_clave: p?.clave,
    p_espera: p?.espera ?? undefined,
  });
  if (error) return malPorChoque(error) ?? mal(errorCenso(error).message);
  const antes = (data as { espera_antes?: unknown } | null)?.espera_antes;
  return bien({
    ...leerTipoDelServicio(data),
    esperaAntes: typeof antes === "number" ? antes : null,
  });
}

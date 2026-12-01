/**
 * «Egresos de hoy» del censo con la sesión de quien mira (app.egresos_de_hoy, 0221): una lectura
 * aparte de app.censo_del_dia (no reescribe la fila del censo).
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { EgresosDeHoy } from "@/lib/dominio/censo";
import { errorCenso } from "./errores";

export async function leerEgresosDeHoy(cliente: ClienteSupabase): Promise<EgresosDeHoy> {
  const { data, error } = await cliente.schema("app").rpc("egresos_de_hoy");
  if (error) throw errorCenso(error);
  return data as unknown as EgresosDeHoy;
}

/** Los de la guardia en curso (07:00–07:00), para la entrega de guardia. */
export async function leerEgresosDeLaGuardia(cliente: ClienteSupabase): Promise<EgresosDeHoy> {
  const { data, error } = await cliente.schema("app").rpc("egresos_de_la_guardia");
  if (error) throw errorCenso(error);
  return data as unknown as EgresosDeHoy;
}

import { codigoDeSqlstate } from "@/lib/datos/errores";
import {
  armarReportes,
  type ReportesCrudo,
  type ReportesDelJefe,
} from "@/lib/dominio/reportes-del-jefe";
import type { SesionJefe } from "./jefatura/comun";

/**
 * Los cuatro reportes de su servicio, en una sola lectura (app.reportes_del_jefe, 1575). `mes`: el primer día del mes de
 * procedimientos y suspendidas; sin él, el de hoy. Un mes que todavía no llega se lee como el de hoy.
 */
export async function leerReportesDelJefe(
  { cliente }: SesionJefe,
  mes: string | null = null,
  ahora = new Date(),
): Promise<ReportesDelJefe> {
  const { data, error } = await cliente
    .schema("app")
    .rpc("reportes_del_jefe", mes ? { p_mes: mes } : {});
  if (!error) return armarReportes(data as unknown as ReportesCrudo, ahora);
  const codigo = codigoDeSqlstate(error.code);
  if (codigo === "dato_invalido" && mes)
    return leerReportesDelJefe({ cliente } as SesionJefe, null, ahora);
  throw new Error(`No se pudieron leer los reportes: ${codigo}`);
}

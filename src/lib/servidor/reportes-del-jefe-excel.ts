import type { SesionJefe } from "@/lib/datos/jefatura/comun";
import { leerReportesDelJefe } from "@/lib/datos/reportes-del-jefe";
import { fechasDelReporte, type ClaveReporte } from "@/lib/dominio/reportes-del-jefe";
import { libroDeExcel } from "./excel";

/**
 * Un reporte del jefe en Excel: las mismas columnas y renglones que la pantalla, con el servicio y las fechas. Se arma al
 * pedirlo y no se guarda (Ángel, 2-ene); en la bitácora queda quién lo bajó. Si no se puede anotar, no se entrega.
 */
export async function excelDelReporte(
  s: SesionJefe,
  clave: ClaveReporte,
  mes: string | null,
  ahora = new Date(),
): Promise<{ archivo: string; libro: Uint8Array<ArrayBuffer> }> {
  const r = await leerReportesDelJefe(s, mes, ahora);
  const { error } = await s.cliente.schema("app").rpc("registrar_lectura", {
    objeto_tipo: `reporte_del_jefe_${clave}`,
    objeto_id: s.jefe.servicioId,
    accion: "exportar",
  });
  if (error) throw new Error("No se pudo anotar la descarga");
  const reporte = r.reportes[clave];
  const libro = libroDeExcel(
    {
      nombre: reporte.titulo,
      titulos: [reporte.titulo, r.servicio, fechasDelReporte(r, clave)],
      encabezados: reporte.columnas.map((c) => c.titulo),
      filas: reporte.renglones.map((x) =>
        x.celdas.map(({ detalle, ...c }) => (detalle ? { texto: `${c.texto} · ${detalle}` } : c)),
      ),
    },
    new Date(`${r.hoy}T12:00:00Z`),
  );
  return { archivo: `${clave}-${reporte.delMes ? r.mes.slice(0, 7) : r.hoy}.xlsx`, libro };
}

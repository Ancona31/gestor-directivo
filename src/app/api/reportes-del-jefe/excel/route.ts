import { connection, type NextRequest } from "next/server";
import { SIN_COMPROBAR, TEXTO_SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { capturaVigente } from "@/lib/datos/censo/exigir-captura";
import { comprobarJefe } from "@/lib/datos/jefatura/comun";
import { esReporte, mesDeLaDireccion } from "@/lib/dominio/reportes-del-jefe";
import { excelDelReporte } from "@/lib/servidor/reportes-del-jefe-excel";

/**
 * El Excel de un reporte del jefe: `?reporte=espera&mes=2026-12`. El servicio sale de la sesión. Solo el jefe o su
 * suplente: se mira aquí y lo vuelve a decidir la base (app.reportes_del_jefe, 1575). Nada se guarda.
 */
export async function GET(peticion: NextRequest) {
  await connection();
  const quien = await capturaVigente();
  if (quien === SIN_COMPROBAR) return fallo(503, TEXTO_SIN_COMPROBAR);
  if (!quien) return fallo(401, "Tu sesión terminó. Vuelve a entrar.");
  const jefe = await comprobarJefe(quien.cliente);
  if (jefe === SIN_COMPROBAR) return fallo(503, TEXTO_SIN_COMPROBAR);
  if (!jefe) return fallo(403, "Solo el jefe del servicio ve los reportes.");
  const clave = peticion.nextUrl.searchParams.get("reporte");
  if (!esReporte(clave)) return fallo(404, "No existe ese reporte.");
  try {
    const { archivo, libro } = await excelDelReporte(
      jefe,
      clave,
      mesDeLaDireccion(peticion.nextUrl.searchParams.get("mes")),
    );
    return new Response(libro, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${archivo}"`,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return fallo(500, "No se pudo generar el Excel. Vuelve a intentarlo.");
  }
}

function fallo(estado: number, mensaje: string): Response {
  return new Response(mensaje, {
    status: estado,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

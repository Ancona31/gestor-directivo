import { connection } from "next/server";
import { SIN_COMPROBAR, TEXTO_SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { capturaVigente } from "@/lib/datos/censo/exigir-captura";
import { ErrorImpreso } from "@/lib/servidor/censo-impreso";
import { generarReporteDelPisoImpreso } from "@/lib/servidor/reporte-del-piso-impreso";

/**
 * PDF del «Reporte del piso» (botón del bloque «Piso» del tablero del servicio). Sin parámetros:
 * el servicio y la unidad salen de la sesión. Solo el jefe o su suplente vigente: lo decide la
 * base (app.reporte_del_piso, 0596), no el botón; quien lo pida a mano sin serlo recibe 403. Nada
 * se guarda en caché.
 */
export async function GET() {
  await connection();
  const quien = await capturaVigente();
  if (quien === SIN_COMPROBAR) return fallo(503, TEXTO_SIN_COMPROBAR);
  if (!quien) return fallo(401, "Tu sesión terminó. Vuelve a entrar.");
  try {
    const r = await generarReporteDelPisoImpreso(quien.cliente);
    return new Response(new Uint8Array(r.pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${r.archivo}"`,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
        "X-Reporte-Hojas": String(r.hojas),
      },
    });
  } catch (e) {
    if (e instanceof ErrorImpreso) return fallo(e.estado, e.message);
    return fallo(500, "No se pudo generar el reporte. Vuelve a intentarlo.");
  }
}

function fallo(estado: number, mensaje: string): Response {
  return new Response(mensaje, {
    status: estado,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

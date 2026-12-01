import { connection } from "next/server";
import { capturaVigente } from "@/lib/datos/censo/exigir-captura";
import { ErrorImpreso, generarCensoImpreso } from "@/lib/servidor/censo-impreso";

/**
 * PDF del censo del servicio de la sesión (botón «Imprimir» del censo). Sin parámetros: el
 * servicio y la unidad salen de la sesión (la RLS), nunca del pedido. Nada se guarda en caché.
 * Con cacheComponents la ruta corre en Node por omisión y no admite `runtime`.
 */
export async function GET() {
  await connection();
  const quien = await capturaVigente();
  if (!quien) return fallo(401, "Tu sesión terminó. Vuelve a entrar con tu enlace.");
  if (quien.captura.tipo === "dispositivo" && !quien.captura.personalId) {
    return fallo(403, "Elige tu nombre antes de imprimir el censo.");
  }
  try {
    const r = await generarCensoImpreso(quien.cliente);
    const t = r.tiempos;
    return new Response(new Uint8Array(r.pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${r.archivo}"`,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
        "Server-Timing": `lectura;dur=${t.lectura}, censo;dur=${t.censo}, registro;dur=${t.registro}, pdf;dur=${t.render}`,
        "X-Censo-Pacientes": String(r.pacientes),
      },
    });
  } catch (e) {
    if (e instanceof ErrorImpreso) return fallo(e.estado, e.message);
    return fallo(500, "No se pudo generar el censo. Vuelve a intentarlo.");
  }
}

function fallo(estado: number, mensaje: string): Response {
  return new Response(mensaje, {
    status: estado,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

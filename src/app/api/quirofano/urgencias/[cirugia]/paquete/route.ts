import { headers } from "next/headers";
import { connection } from "next/server";
import { capturaVigente } from "@/lib/datos/censo/exigir-captura";
import { origenPublico } from "@/lib/servidor/origen";
import { ErrorPaquete, generarPaqueteUrgencia } from "@/lib/servidor/quirofano/paquete-urgencia";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * PDF del paquete de una urgencia (Quirófano, Q3C): solicitud quirúrgica con el QR de cierre,
 * laboratorios y, si se piden paquetes, banco de sangre. La base decide si la urgencia es del
 * servicio de la sesión y entrega un token nuevo para el QR; servicio y unidad salen de la sesión.
 * Nada se guarda en caché.
 *
 * FRONTERA: hojas en papel que se entregan en mano. Nada se envía a ningún sistema.
 */
export async function GET(
  _peticion: Request,
  { params }: { params: Promise<{ cirugia: string }> },
) {
  await connection();
  const { cirugia } = await params;
  if (!UUID.test(cirugia)) return fallo(404, "Esa urgencia no existe.");
  const quien = await capturaVigente();
  if (!quien) return fallo(401, "Tu sesión terminó. Vuelve a entrar.");
  if (quien.captura.tipo === "dispositivo" && !quien.captura.personalId) {
    return fallo(403, "Elige tu nombre antes de imprimir.");
  }
  try {
    const r = await generarPaqueteUrgencia(quien.cliente, cirugia, origenPublico(await headers()));
    return new Response(new Uint8Array(r.pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${r.archivo}"`,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
        "X-Paquete-Hojas": String(r.hojas),
      },
    });
  } catch (e) {
    if (e instanceof ErrorPaquete) return fallo(e.estado, e.message);
    return fallo(500, "No se pudo generar el paquete. Vuelve a intentarlo.");
  }
}

function fallo(estado: number, mensaje: string): Response {
  return new Response(mensaje, {
    status: estado,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

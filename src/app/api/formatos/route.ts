import { connection } from "next/server";
import { SIN_COMPROBAR, TEXTO_SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { capturaVigente } from "@/lib/datos/censo/exigir-captura";
import { ErrorFormato, generarFormato, normalizarPedido } from "@/lib/servidor/formatos";

/**
 * PDF de un formato imprimible (0391): vista previa, emisión (registra la hoja con su folio),
 * reimpresión y plantilla en blanco. El cuerpo trae el modo, el formato, el paciente (estancia),
 * el pendiente que lo originó si lo hay y lo capturado; todo se normaliza contra listas cerradas y
 * se busca solo dentro del servicio de la sesión. Servicio, unidad y persona salen de la sesión.
 *
 * FRONTERA: hojas en papel que se entregan en mano. Nada se envía a ningún sistema.
 */
export async function POST(peticion: Request) {
  await connection();
  let cuerpo: unknown;
  try {
    const texto = await peticion.text();
    if (texto.length > 32_768) return fallo(413, "Lo capturado es demasiado largo.");
    cuerpo = texto ? JSON.parse(texto) : null;
  } catch {
    return fallo(400, "No se entendió qué imprimir.");
  }
  const quien = await capturaVigente();
  if (quien === SIN_COMPROBAR) return fallo(503, TEXTO_SIN_COMPROBAR);
  if (!quien) return fallo(401, "Tu sesión terminó. Vuelve a entrar con tu enlace.");
  if (quien.captura.tipo === "dispositivo" && !quien.captura.personalId) {
    return fallo(403, "Elige tu nombre antes de imprimir.");
  }
  try {
    const r = await generarFormato(quien.cliente, normalizarPedido(cuerpo));
    return new Response(new Uint8Array(r.pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${r.archivo}"`,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
        "X-Formato-Hojas": String(r.hojas),
        ...(r.folio ? { "X-Formato-Folio": String(r.folio) } : {}),
        ...(r.id ? { "X-Formato-Id": r.id } : {}),
      },
    });
  } catch (e) {
    if (e instanceof ErrorFormato) return fallo(e.estado, e.message);
    return fallo(500, "No se pudo generar la hoja. Vuelve a intentarlo.");
  }
}

function fallo(estado: number, mensaje: string): Response {
  return new Response(mensaje, {
    status: estado,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

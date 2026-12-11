import { NextResponse, type NextRequest } from "next/server";
import { clienteServidor } from "@/lib/datos/servidor";
import { canjearQr } from "@/lib/servidor/quirofano/qr";

/**
 * El QR de la hoja quirúrgica (Q3B; lo imprime Q3A): `/q/<token>`. Con la sesión de captura del
 * mismo servicio (el teléfono ya registrado de un residente o médico), abre directo el cierre de
 * esa cirugía. Sin ella, a `/q/entrar`, que pide nombre y PIN (el contrato de Acceso, sin tocarlo) y
 * vuelve aquí. El token viaja en el fragmento (#t=…): no llega a los registros del servidor ni al
 * Referer. Respuesta sin caché.
 */
export async function GET(request: NextRequest, contexto: RouteContext<"/q/[token]">) {
  const { token } = await contexto.params;
  let destino: string;
  try {
    const r = await canjearQr(await clienteServidor(), token);
    destino =
      r.resultado === "ok"
        ? `/quirofano/cierre/${r.cirugiaId}?via=qr`
        : `/q/entrar?r=${r.resultado}#t=${encodeURIComponent(token)}`;
  } catch {
    destino = `/q/entrar?r=identificarse#t=${encodeURIComponent(token)}`;
  }
  const respuesta = NextResponse.redirect(new URL(destino, request.url), 303);
  respuesta.headers.set("Cache-Control", "private, no-store");
  respuesta.headers.set("Referrer-Policy", "no-referrer");
  respuesta.headers.set("X-Robots-Tag", "noindex");
  return respuesta;
}

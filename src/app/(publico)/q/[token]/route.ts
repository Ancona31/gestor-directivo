import { NextResponse, type NextRequest } from "next/server";
import { SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { clienteServidor } from "@/lib/datos/servidor";
import { canjearQr } from "@/lib/servidor/quirofano/qr";

/**
 * El QR de la hoja quirúrgica (Q3B; lo imprime Q3A): `/q/<token>`. Con la sesión de captura del
 * mismo servicio (el teléfono ya registrado de un residente o médico), abre directo el cierre de
 * esa cirugía. Sin ella, a `/q/entrar`, que pide nombre y PIN (el contrato de Acceso, sin tocarlo) y
 * vuelve aquí. Si falló la lectura, `/q/entrar` lo dice y deja reintentar, sin pedir el nombre. El token viaja en el fragmento (#t=…): no llega a los registros del servidor ni al
 * Referer. Respuesta sin caché.
 */
export async function GET(_peticion: NextRequest, contexto: RouteContext<"/q/[token]">) {
  const { token } = await contexto.params;
  let destino: string;
  try {
    const r = await canjearQr(await clienteServidor(), token);
    destino =
      r.resultado === "ok"
        ? `/quirofano/cierre/${r.cirugiaId}?via=qr`
        : `/q/entrar?r=${r.resultado}#t=${encodeURIComponent(token)}`;
  } catch (e) {
    console.error("no se pudo leer el QR de cierre", e);
    destino = `/q/entrar?r=${SIN_COMPROBAR}#t=${encodeURIComponent(token)}`;
  }
  // Location relativa: el mismo origen con el que llegó el teléfono (detrás del proxy, `request.url`
  // puede traer otro host y las cookies de la sesión no viajarían).
  return new NextResponse(null, {
    status: 303,
    headers: {
      Location: destino,
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex",
    },
  });
}

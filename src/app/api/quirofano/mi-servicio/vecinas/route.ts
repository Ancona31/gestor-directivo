import { connection, NextResponse, type NextRequest } from "next/server";
import { CABECERAS_SIN_RASTRO } from "@/lib/acceso/canje";
import { comprobar, SIN_COMPROBAR, TEXTO_SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { sesionDeCaptura } from "@/lib/datos/censo/sesion";
import { leerVecinasMs } from "@/lib/datos/quirofano/mi-servicio/carga";
import { clienteServidor } from "@/lib/datos/servidor";

/**
 * La semana anterior y la siguiente de «Mi servicio», por adelantado, para la memoria de la pantalla.
 *   GET ?lunes=AAAA-MM-DD[&huella=la de las que ya tiene] → las dos semanas, o { igual: true }
 *
 * Es una ruta y no una acción: las acciones hacen fila en el navegador, y un guardado no debe esperar a
 * esta lectura. El servicio lo pone la base, nunca la petición. Nada se guarda en caché.
 */
export async function GET(peticion: NextRequest) {
  await connection();
  const responder = (cuerpo: object, status = 200) =>
    NextResponse.json(cuerpo, { status, headers: CABECERAS_SIN_RASTRO });
  const q = peticion.nextUrl.searchParams;
  const cliente = await clienteServidor();
  // Las semanas se leen a la vez que se comprueba la sesión; sin sesión, no se contestan.
  const lectura = leerVecinasMs(cliente, {
    lunes: q.get("lunes") ?? "",
    huella: q.get("huella"),
  }).catch(() => null);
  const captura = await comprobar(sesionDeCaptura(cliente));
  if (captura === SIN_COMPROBAR) return responder({ ok: false, error: TEXTO_SIN_COMPROBAR }, 503);
  if (!captura) return responder({ ok: false }, 401);
  const vecinas = await lectura;
  return vecinas ? responder(vecinas) : responder({ ok: false }, 502);
}

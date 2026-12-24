import { connection, NextResponse, type NextRequest } from "next/server";
import { CABECERAS_SIN_RASTRO } from "@/lib/acceso/canje";
import { comprobar, SIN_COMPROBAR, TEXTO_SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { sesionDeCaptura } from "@/lib/datos/censo/sesion";
import { buscarCie10ConLado } from "@/lib/datos/quirofano/cie";
import { buscarProcedimientosQuirofano } from "@/lib/datos/quirofano/procedimientos";
import { clienteServidor } from "@/lib/datos/servidor";

/**
 * Buscador CIE de Quirófano (solicitud externa, urgencias y cierre).
 *   GET ?catalogo=cie10&q=texto → diagnósticos, lo más usado del servicio primero y si llevan lado
 *   GET ?catalogo=cie9&q=texto  → operaciones, con el diccionario del cirujano (solo cirugías)
 *
 * Es una ruta y no una acción, como la de Piso (/api/censo/diagnosticos): el navegador cancela la
 * búsqueda vieja y la nueva no hace fila detrás. Mismas búsquedas y misma guarda que las acciones
 * (personal con sesión vigente o el jefe); la sesión se comprueba a la vez que se busca y sin ella
 * no sale nada. El servicio lo pone la base, nunca la petición. Nada se guarda en caché.
 */
const BUSCADORES = { cie10: buscarCie10ConLado, cie9: buscarProcedimientosQuirofano };

export async function GET(peticion: NextRequest) {
  await connection();
  const responder = (cuerpo: object, status = 200) =>
    NextResponse.json(cuerpo, { status, headers: CABECERAS_SIN_RASTRO });
  const catalogo = peticion.nextUrl.searchParams.get("catalogo");
  if (catalogo !== "cie10" && catalogo !== "cie9") return responder({ ok: false }, 400);
  const cliente = await clienteServidor();
  // La búsqueda sale a la vez que la comprobación de la sesión; sin sesión, no se contesta.
  const busqueda = BUSCADORES[catalogo](
    cliente,
    peticion.nextUrl.searchParams.get("q") ?? "",
  ).catch(() => null);
  const captura = await comprobar(sesionDeCaptura(cliente));
  if (captura === SIN_COMPROBAR) return responder({ ok: false, error: TEXTO_SIN_COMPROBAR }, 503);
  if (!captura) return responder({ ok: false }, 401);
  const valor = await busqueda;
  return valor ? responder({ ok: true, valor }) : responder({ ok: false }, 502);
}

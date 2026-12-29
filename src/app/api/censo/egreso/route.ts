import type { NextRequest } from "next/server";
import { esUuid } from "@/lib/archivos/ids";
import { leerEgresoSobreLaFicha, pedidoDeEgreso } from "@/lib/datos/censo/egreso";
import { peticionInvalida, quienLee, responder } from "../respuestas";

/**
 * Lo que necesita el egreso para abrirse sobre la ficha (1590), con los mismos parámetros que su página.
 *   GET ?estancia=id[&tipo=…][&servicio=…][&se_fue=1]
 *   → { ok, valor }; `valor` es null si ya no está en el censo o si algo no lo deja salir: su página lo dice.
 */
export async function GET(peticion: NextRequest) {
  const consulta = peticion.nextUrl.searchParams;
  const estancia = consulta.get("estancia");
  if (!esUuid(estancia)) return peticionInvalida();
  const quien = await quienLee();
  if (quien instanceof Response) return quien;
  try {
    const pedido = pedidoDeEgreso(Object.fromEntries(consulta));
    const valor = await leerEgresoSobreLaFicha(quien.cliente, estancia, quien.personalId, pedido);
    return responder({ ok: true, valor }, 200, quien.cabeceras);
  } catch (e) {
    console.error(`[egreso] no se leyó: ${e instanceof Error ? e.message : e}`);
    return responder({ ok: false, error: "No se pudo leer lo de su egreso." }, 502);
  }
}

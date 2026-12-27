import type { NextRequest } from "next/server";
import {
  leerEgreso,
  pacienteDeSalida,
  pedidoDeEgreso,
  type EgresoSobreLaFicha,
} from "@/componentes/censo/salidas/datos-del-egreso";
import { esUuid } from "@/lib/archivos/ids";
import { leerCensoDelDia } from "@/lib/datos/censo";
import { leerVigente } from "@/lib/datos/censo/vigente";
import { peticionInvalida, quienLee, responder } from "../respuestas";

/**
 * Lo que necesita el egreso para abrirse sobre la ficha (1461), con los mismos parámetros que su página.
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
    // Antes que el censo: si algo cambia entre las dos lecturas, se avisa de más y no de menos.
    const ahora = await leerVigente(quien.cliente, estancia, null);
    const censo = await leerCensoDelDia(quien.cliente);
    const f = censo.pacientes.find((x) => x.estancia_id === estancia);
    const e = f
      ? await leerEgreso(quien.cliente, censo, f, pedidoDeEgreso(Object.fromEntries(consulta)))
      : null;
    const valor: EgresoSobreLaFicha | null =
      f && e && !("bloqueo" in e)
        ? { ...e, ahora, p: pacienteDeSalida(f, quien.personalId) }
        : null;
    return responder({ ok: true, valor }, 200, quien.cabeceras);
  } catch (e) {
    console.error(`[egreso] no se leyó: ${e instanceof Error ? e.message : e}`);
    return responder({ ok: false, error: "No se pudo leer lo de su egreso." }, 502);
  }
}

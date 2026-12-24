import { after, type NextRequest } from "next/server";
import { esUuid } from "@/lib/archivos/ids";
import { ErrorCenso } from "@/lib/datos/censo/errores";
import { leerEvidenciaDelPase } from "@/lib/datos/censo/evidencia";
import { verMiniaturas } from "@/lib/datos/censo/miniaturas";
import { hacerMiniaturasFaltantes } from "@/lib/servidor/privilegiado/miniaturas";
import { peticionInvalida, quienLee, responder } from "../respuestas";

/**
 * «Evidencia reciente» de una tarjeta del pase.
 *   GET ?estancia=id              → solo datos (las tarjetas vecinas)
 *   GET ?estancia=id&miniaturas=1 → con las miniaturas de su tira (la tarjeta a la vista)
 */
export async function GET(peticion: NextRequest) {
  const consulta = peticion.nextUrl.searchParams;
  const estancia = consulta.get("estancia");
  if (!esUuid(estancia)) return peticionInvalida();
  const quien = await quienLee();
  if (quien instanceof Response) return quien;
  const { cliente, cabeceras } = quien;
  try {
    const valor = await leerEvidenciaDelPase(cliente, estancia, {
      ver:
        consulta.get("miniaturas") === "1"
          ? async (ids) => {
              const { miniaturas, faltan } = await verMiniaturas(cliente, ids);
              if (faltan.length) after(() => hacerMiniaturasFaltantes(cliente, faltan));
              return miniaturas;
            }
          : undefined,
    });
    return responder({ ok: true, valor }, 200, cabeceras);
  } catch (e) {
    if (!(e instanceof ErrorCenso))
      console.error(`[evidencia] no se leyó: ${e instanceof Error ? e.message : e}`);
    return responder({ ok: false, error: "No se pudo leer la evidencia." }, 502);
  }
}

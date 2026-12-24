import { after, type NextRequest } from "next/server";
import { CABECERAS_SIN_RASTRO } from "@/lib/acceso/canje";
import { esUuid } from "@/lib/archivos/ids";
import { leerFicha } from "@/lib/datos/censo/ficha";
import { verMiniaturas } from "@/lib/datos/censo/miniaturas";
import { partesDeLista } from "@/lib/dominio/censo/lectura-ficha";
import { urlsDeLectura } from "@/lib/servidor/archivos";
import { hacerMiniaturasFaltantes } from "@/lib/servidor/privilegiado/miniaturas";
import { peticionInvalida, quienLee } from "../respuestas";

/**
 * Lo que la ficha del paciente lee aparte del censo, en una sola petición.
 *   GET ?estancia=id                     → todo, con las direcciones firmadas de sus placas
 *                                          y las miniaturas de sus fotos
 *   GET ?estancia=id&partes=historial,…  → solo eso (tras guardar, en vivo o «Reintentar»)
 * Responde una línea de JSON por parte, en cuanto está (lib/dominio/censo/lectura-ficha.ts).
 *
 * La sesión se comprueba una vez, antes de contestar; el servicio sale de ella y la base decide si el
 * internamiento es suyo. Si el navegador cancela, ya no se firma ni se registra nada más.
 */
export async function GET(peticion: NextRequest) {
  const consulta = peticion.nextUrl.searchParams;
  const estancia = consulta.get("estancia");
  const partes = partesDeLista(consulta.get("partes"));
  if (!esUuid(estancia) || !partes) return peticionInvalida();
  const quien = await quienLee();
  if (quien instanceof Response) return quien;
  const { cliente, cabeceras } = quien;

  const cancelada = () => peticion.signal.aborted;
  const alAbrir = !consulta.has("partes");
  const faltan: string[] = [];
  // Las de fotos de antes se hacen con la respuesta ya enviada.
  if (alAbrir) after(() => hacerMiniaturasFaltantes(cliente, faltan));
  const letras = new TextEncoder();
  const flujo = new ReadableStream<Uint8Array>({
    async start(control) {
      await leerFicha(cliente, estancia, {
        partes,
        alLlegar: (linea) => {
          if (!cancelada()) control.enqueue(letras.encode(`${JSON.stringify(linea)}\n`));
        },
        ...(alAbrir && {
          firmar: async (ids) => (cancelada() ? {} : urlsDeLectura(cliente, ids)),
          verMiniaturas: async (ids) => {
            if (cancelada()) return {};
            const m = await verMiniaturas(cliente, ids);
            faltan.push(...m.faltan);
            return m.miniaturas;
          },
        }),
      });
      if (!cancelada()) control.close();
    },
  });
  // text/plain y no ndjson: así se comprime en el camino.
  return new Response(flujo, {
    headers: {
      ...CABECERAS_SIN_RASTRO,
      ...cabeceras,
      "Content-Type": "text/plain; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

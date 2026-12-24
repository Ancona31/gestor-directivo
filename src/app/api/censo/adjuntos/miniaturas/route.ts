import { after, type NextRequest } from "next/server";
import { idsDeLista } from "@/lib/archivos/ids";
import { ErrorCenso } from "@/lib/datos/censo/errores";
import { verMiniaturas } from "@/lib/datos/censo/miniaturas";
import { hacerMiniaturasFaltantes } from "@/lib/servidor/privilegiado/miniaturas";
import { peticionInvalida, quienLee, responder, sinSesion } from "../../respuestas";

/**
 * Miniaturas de fotos adjuntas, todas en una respuesta.
 *   GET ?archivos=id,id…  → { ok, valor: { [archivo]: "data:image/webp;base64,…" | null } }
 * Cada una deja su lectura «miniatura» en la bitácora. Las que faltan (fotos de antes) se hacen con la
 * respuesta ya enviada.
 */
export async function GET(peticion: NextRequest) {
  const ids = idsDeLista(peticion.nextUrl.searchParams.get("archivos"));
  if (!ids) return peticionInvalida();
  const quien = await quienLee();
  if (quien instanceof Response) return quien;
  const { cliente, cabeceras } = quien;
  try {
    const { miniaturas, faltan } = await verMiniaturas(cliente, ids);
    if (faltan.length) after(() => hacerMiniaturasFaltantes(cliente, faltan));
    return responder({ ok: true, valor: miniaturas }, 200, cabeceras);
  } catch (e) {
    if (e instanceof ErrorCenso && e.codigo === "sin_permiso") return sinSesion();
    console.error(`[miniaturas] no se leyeron: ${e instanceof Error ? e.message : e}`);
    return responder({ ok: false, error: "No se pudieron leer las miniaturas." }, 502);
  }
}

import type { NextRequest } from "next/server";
import { idsDeLista } from "@/lib/archivos/ids";
import { abrirArchivos, urlsDeLectura } from "@/lib/servidor/archivos";
import { peticionInvalida, quienLee, responder } from "../../respuestas";

/**
 * Direcciones firmadas (60 s) para abrir uno o varios adjuntos completos.
 *   GET ?archivos=id,id…  → { ok, valor: { [archivo]: { url, mime } } }
 *   …&registrar=1        → { ok, valor: [archivo] }: ya está en memoria y se vuelve a enseñar
 * Una lectura «ver» en la bitácora por archivo. Lo que la sesión no puede ver no viene.
 */
export async function GET(peticion: NextRequest) {
  const ids = idsDeLista(peticion.nextUrl.searchParams.get("archivos"));
  if (!ids) return peticionInvalida();
  const quien = await quienLee();
  if (quien instanceof Response) return quien;
  const { cliente, cabeceras } = quien;
  try {
    if (peticion.nextUrl.searchParams.get("registrar") === "1")
      return responder(
        { ok: true, valor: (await abrirArchivos(cliente, ids)).map((a) => a.id) },
        200,
        cabeceras,
      );
    return responder({ ok: true, valor: await urlsDeLectura(cliente, ids) }, 200, cabeceras);
  } catch (e) {
    console.error(`[adjuntos] fallaron las direcciones: ${e instanceof Error ? e.message : e}`);
    return responder({ ok: false, error: "No se pudo abrir. Vuelve a intentarlo." }, 502);
  }
}

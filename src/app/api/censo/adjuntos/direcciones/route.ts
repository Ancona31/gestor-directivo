import type { NextRequest } from "next/server";
import { idsDeLista } from "@/lib/archivos/ids";
import { abrirArchivos, urlsDeLectura } from "@/lib/servidor/archivos";
import { clienteQueLee, peticionInvalida, responder, sinSesion } from "../../respuestas";

/**
 * Direcciones firmadas (60 s) para abrir uno o varios adjuntos completos.
 *   GET ?archivos=id,id…  → { ok, valor: { [archivo]: { url, mime } } }
 *   …&registrar=1        → { ok, valor: [archivo] }: ya está en memoria y se vuelve a enseñar
 * Una lectura «ver» en la bitácora por archivo. Lo que la sesión no puede ver no viene.
 */
export async function GET(peticion: NextRequest) {
  const ids = idsDeLista(peticion.nextUrl.searchParams.get("archivos"));
  if (!ids) return peticionInvalida();
  const cliente = await clienteQueLee();
  if (!cliente) return sinSesion();
  try {
    if (peticion.nextUrl.searchParams.get("registrar") === "1")
      return responder({ ok: true, valor: (await abrirArchivos(cliente, ids)).map((a) => a.id) });
    return responder({ ok: true, valor: await urlsDeLectura(cliente, ids) });
  } catch (e) {
    console.error(`[adjuntos] fallaron las direcciones: ${e instanceof Error ? e.message : e}`);
    return responder({ ok: false, error: "No se pudo abrir. Vuelve a intentarlo." }, 502);
  }
}

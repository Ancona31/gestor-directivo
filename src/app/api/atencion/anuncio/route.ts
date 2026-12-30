import { NextResponse, type NextRequest } from "next/server";
import { SIN_COMPROBAR, TEXTO_SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { comprobarJefe, type SesionJefe } from "@/lib/datos/jefatura/comun";
import { clienteServidor } from "@/lib/datos/servidor";
import { BYTES_DE_LA_IMAGEN } from "@/lib/dominio/atencion";
import { leerImagen } from "@/lib/servidor/anuncios";
import { subirImagen } from "@/lib/servidor/privilegiado/imagen-de-anuncio";
import { cuerpoHasta, imagenJpg } from "./imagen";

/**
 * La imagen de un anuncio de la tele (1447), solo para el jefe y su suplente:
 *  · GET ?imagen=<id> → la de su servicio, para verla en Atención a pacientes.
 *  · POST (el archivo tal cual) → la guarda en la carpeta de su servicio y contesta su id.
 */
export async function GET(peticion: NextRequest) {
  return conJefe(async (s) => {
    const jpg = await leerImagen(s, peticion.nextUrl.searchParams.get("imagen") ?? "");
    return jpg ? imagenJpg(jpg) : error(404, "No se pudo leer la imagen.");
  });
}

export async function POST(peticion: NextRequest) {
  const demasiado = () => error(413, "La imagen pesa mucho. Usa una más chica.");
  if (Number(peticion.headers.get("content-length") ?? 0) > BYTES_DE_LA_IMAGEN) return demasiado();
  return conJefe(async (s) => {
    const bytes = await cuerpoHasta(peticion.body, BYTES_DE_LA_IMAGEN);
    if (!bytes) return demasiado();
    const r = await subirImagen(s, bytes);
    if ("imagen" in r) return NextResponse.json(r, { headers: { "Cache-Control": "no-store" } });
    if (r.error === "pesada") return demasiado();
    if (r.error === "ilegible")
      return error(400, "No se pudo abrir esa imagen. Usa una foto en JPG o PNG.");
    if (r.error === "muchas")
      return error(429, "Ya se subieron muchas imágenes hoy. Vuelve a intentarlo mañana.");
    return error(503, "No se pudo subir la imagen. Vuelve a intentarlo.");
  });
}

const error = (status: number, texto: string) =>
  NextResponse.json({ error: texto }, { status, headers: { "Cache-Control": "no-store" } });

async function conJefe(hacer: (s: SesionJefe) => Promise<Response>): Promise<Response> {
  const s = await comprobarJefe(await clienteServidor());
  if (s === SIN_COMPROBAR) return error(503, TEXTO_SIN_COMPROBAR);
  return s ? hacer(s) : error(401, "Tu sesión de jefe terminó. Vuelve a entrar.");
}

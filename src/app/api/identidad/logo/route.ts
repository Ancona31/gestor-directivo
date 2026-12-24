import { connection } from "next/server";
import { SIN_COMPROBAR, TEXTO_SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { clienteServidor } from "@/lib/datos/servidor";
import { LOGO_BYTES_MAX, RANURAS_LOGO, type RanuraLogo } from "@/lib/dominio/identidad";
import {
  bytesDelLogo,
  comprobarIdentidad,
  ErrorIdentidad,
  subirLogo,
} from "@/lib/servidor/identidad";

/**
 * Logo de la identidad de la unidad (0390). Sin URLs públicas: el PNG se sirve desde aquí con la
 * sesión de quien lo pide (la política del bucket solo deja leer la carpeta de su servicio).
 *
 *  · GET ?ranura=principal|secundario → el PNG guardado (vista previa de Configuración).
 *  · POST (multipart, campos `ranura` y `archivo`) → solo el jefe: valida el archivo por sus bytes
 *    (PNG, JPG o SVG, hasta 1 MB), lo convierte a PNG y lo liga a su servicio.
 *
 * Ningún id de servicio ni de unidad viaja en el pedido: la carpeta sale de la cuenta del jefe.
 */
export async function GET(peticion: Request) {
  await connection();
  const ranura = ranuraDe(new URL(peticion.url).searchParams.get("ranura"));
  if (!ranura) return texto(400, "Logo desconocido.");
  const cliente = await clienteServidor();
  const identidad = await comprobarIdentidad(cliente);
  if (identidad === SIN_COMPROBAR) return texto(503, TEXTO_SIN_COMPROBAR);
  if (!identidad) return texto(401, "Tu sesión terminó. Vuelve a entrar.");
  const logo = ranura === "principal" ? identidad.logo : identidad.logoSecundario;
  if (!logo) return texto(404, "Sin logo.");
  const png = await bytesDelLogo(cliente, logo.ruta);
  if (!png) return texto(404, "No se pudo leer el logo.");
  return new Response(new Uint8Array(png), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}

export async function POST(peticion: Request) {
  await connection();
  const largo = Number(peticion.headers.get("content-length") ?? 0);
  if (largo > LOGO_BYTES_MAX + 64_000) return texto(413, "El logo debe pesar como máximo 1 MB.");
  let forma: FormData;
  try {
    forma = await peticion.formData();
  } catch {
    return texto(400, "No se entendió el archivo.");
  }
  const ranura = ranuraDe(forma.get("ranura"));
  const archivo = forma.get("archivo");
  if (!ranura) return texto(400, "Logo desconocido.");
  if (!(archivo instanceof Blob)) return texto(400, "Elige un archivo.");
  if (archivo.size > LOGO_BYTES_MAX) return texto(413, "El logo debe pesar como máximo 1 MB.");
  const cliente = await clienteServidor();
  try {
    const identidad = await subirLogo(cliente, ranura, new Uint8Array(await archivo.arrayBuffer()));
    return Response.json(
      { logo: identidad.logo, logoSecundario: identidad.logoSecundario },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    if (e instanceof ErrorIdentidad) return texto(e.estado, e.message);
    return texto(500, "No se pudo guardar el logo. Vuelve a intentarlo.");
  }
}

function ranuraDe(x: unknown): RanuraLogo | null {
  return typeof x === "string" && (RANURAS_LOGO as readonly string[]).includes(x)
    ? (x as RanuraLogo)
    : null;
}

function texto(estado: number, mensaje: string): Response {
  return new Response(mensaje, {
    status: estado,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

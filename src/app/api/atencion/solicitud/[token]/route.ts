import { NextResponse, type NextRequest } from "next/server";
import { SIN_COMPROBAR, TEXTO_SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { comprobarJefe } from "@/lib/datos/jefatura/comun";
import { clienteServidor } from "@/lib/datos/servidor";
import { documentoEnPDF } from "@/lib/servidor/atencion";
import { origenPublico } from "@/lib/servidor/origen";

const SIN_CACHE = { "Cache-Control": "no-store" };
const error = (status: number, texto: string) =>
  NextResponse.json({ error: texto }, { status, headers: SIN_CACHE });

/**
 * La solicitud de cambio de médico de una queja, en PDF, para el jefe y su suplente (1526). Es la misma hoja que tiene el
 * paciente (api/atencion/documento), pero la abre su sesión: también con la página de los pacientes apagada.
 */
export async function GET(
  peticion: NextRequest,
  { params }: RouteContext<"/api/atencion/solicitud/[token]">,
) {
  const s = await comprobarJefe(await clienteServidor());
  if (s === SIN_COMPROBAR) return error(503, TEXTO_SIN_COMPROBAR);
  if (!s) return error(401, "Tu sesión de jefe terminó. Vuelve a entrar.");
  try {
    const pdf = await documentoEnPDF(
      (await params).token,
      null,
      origenPublico(peticion.headers),
      s,
    );
    return pdf
      ? new Response(new Uint8Array(pdf.bytes), {
          headers: {
            ...SIN_CACHE,
            "Content-Type": "application/pdf",
            "Content-Disposition": `inline; filename="${pdf.nombre}"`,
          },
        })
      : error(404, "No se pudo abrir la solicitud.");
  } catch {
    return error(503, "No se pudo abrir la solicitud.");
  }
}

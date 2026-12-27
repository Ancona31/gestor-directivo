import type { NextRequest } from "next/server";
import { documentoEnPDF, logoDelDocumento } from "@/lib/servidor/atencion";
import { ipDelCliente, origenPublico } from "@/lib/servidor/origen";
import { CABECERAS, esRobot } from "../../../quirofano/dia/leer";

/** La hoja en PDF para descargarla o, con `?logo=principal|secundario`, uno de sus logos; solo mientras abre. */
export async function GET(
  peticion: NextRequest,
  { params }: RouteContext<"/api/atencion/documento/[token]">,
) {
  const { token } = await params;
  const no = (status: number) => new Response(null, { status, headers: CABECERAS });
  if (esRobot(peticion)) return no(404);
  const ip = ipDelCliente(peticion.headers);
  const logo = peticion.nextUrl.searchParams.get("logo");
  try {
    if (logo !== null) {
      const png = await logoDelDocumento(
        token,
        ip,
        logo === "secundario" ? "secundario" : "principal",
      );
      return png
        ? new Response(png, { headers: { ...CABECERAS, "Content-Type": "image/png" } })
        : no(404);
    }
    const pdf = await documentoEnPDF(token, ip, origenPublico(peticion.headers));
    return pdf
      ? new Response(new Uint8Array(pdf.bytes), {
          headers: {
            ...CABECERAS,
            "Content-Type": "application/pdf",
            "Content-Disposition": `attachment; filename="${pdf.nombre}"`,
          },
        })
      : no(404);
  } catch {
    return no(503);
  }
}

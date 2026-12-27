import type { NextRequest } from "next/server";
import { ipDelCliente } from "@/lib/servidor/origen";
import { logoDelEnlace } from "@/lib/servidor/quirofano/programacion-publica";
import { CABECERAS, esRobot } from "../../leer";

/** El logo del hospital en la programación pública (1394), solo mientras su enlace abre. A un robot, nada. */
export async function GET(
  peticion: NextRequest,
  { params }: RouteContext<"/api/quirofano/dia/[token]/logo">,
) {
  const { token } = await params;
  const png = esRobot(peticion)
    ? null
    : await logoDelEnlace(token, ipDelCliente(peticion.headers)).catch(() => null);
  return png
    ? new Response(png, { headers: { ...CABECERAS, "Content-Type": "image/png" } })
    : new Response(null, { status: 404, headers: CABECERAS });
}

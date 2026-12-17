import type { NextRequest } from "next/server";
import { recibirEnlaceDeRegistro } from "@/lib/servidor/enlace-registro";

/**
 * /r/<código del enlace de invitación> (Jefatura › Accesos › «Invitar con un enlace», 0829):
 * recuerda el enlace en este teléfono y lleva a /registro (src/lib/servidor/enlace-registro.ts).
 */
export async function GET(_request: NextRequest, contexto: RouteContext<"/r/[codigo]">) {
  const { codigo } = await contexto.params;
  return recibirEnlaceDeRegistro(codigo);
}

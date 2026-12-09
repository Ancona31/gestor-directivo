import type { NextRequest } from "next/server";
import { recibirDireccionDelHospital } from "@/lib/servidor/hospital";

/**
 * /h/<código del hospital>: deja el hospital recordado en este equipo y lleva a /entrada
 * (src/lib/servidor/hospital.ts). Un código que no es de ningún hospital lleva a /entrada sin
 * recordar nada.
 */
export async function GET(request: NextRequest, contexto: RouteContext<"/h/[codigo]">) {
  const { codigo } = await contexto.params;
  return recibirDireccionDelHospital(codigo, request.nextUrl.searchParams.get("c"));
}

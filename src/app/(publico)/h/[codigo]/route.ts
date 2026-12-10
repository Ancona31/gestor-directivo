import type { NextRequest } from "next/server";
import { recibirDireccionDelHospital } from "@/lib/servidor/hospital";

/**
 * /h/<código del hospital>: deja el hospital recordado en este equipo y lleva a /entrada
 * (src/lib/servidor/hospital.ts). Un código que no es de ningún hospital lleva a /entrada sin
 * recordar nada. El QR de la hoja trae a la persona y su código en el fragmento (#…), que nunca
 * llega aquí: el navegador lo conserva al seguir la redirección.
 */
export async function GET(_request: NextRequest, contexto: RouteContext<"/h/[codigo]">) {
  const { codigo } = await contexto.params;
  return recibirDireccionDelHospital(codigo);
}

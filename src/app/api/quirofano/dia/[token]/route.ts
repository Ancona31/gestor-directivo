import type { NextRequest } from "next/server";
import { leerElDia } from "../leer";

/**
 * La primera lectura de la página pública del día (1334), ya dibujada. Es un GET para que el navegador la
 * pida desde el principio (`<link rel="preload">`), sin esperar a los estilos ni al programa. El token va en la
 * dirección, igual que en la de la página; las siguientes lecturas lo llevan en el cuerpo.
 */
export async function GET(
  peticion: NextRequest,
  { params }: RouteContext<"/api/quirofano/dia/[token]">,
) {
  return leerElDia(peticion, (await params).token, true);
}

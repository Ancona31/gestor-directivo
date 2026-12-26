import { NextResponse, type NextRequest } from "next/server";
import { CABECERAS_SIN_RASTRO } from "@/lib/acceso/canje";
import { huellaDelDia } from "@/lib/servidor/privilegiado/enlace-del-dia";

/**
 * La página pública del día, abierta, pregunta si su enlace sigue vigente (1319). Sin sesión: la llave es
 * el token, que va en el cuerpo para que no quede en los registros. Contesta la huella o null; ningún
 * dato de la programación pasa por aquí.
 */
export async function POST(peticion: NextRequest) {
  const cuerpo: unknown = await peticion.json().catch(() => null);
  const token = (cuerpo as { token?: unknown } | null)?.token;
  try {
    const huella = typeof token === "string" ? await huellaDelDia(token) : null;
    return NextResponse.json({ huella }, { headers: CABECERAS_SIN_RASTRO });
  } catch {
    return NextResponse.json({ error: true }, { status: 503, headers: CABECERAS_SIN_RASTRO });
  }
}

import { NextResponse } from "next/server";
import { connection } from "next/server";
import { VERSION_APP } from "@/lib/navegacion/version-nueva";

/**
 * Versión de la compilación que sirve este despliegue. La app abierta la compara con la suya
 * (AvisoVersionNueva) para recargarse sola en un momento seguro. Ligera a propósito (no toca
 * Supabase, a diferencia de /api/salud), pública, sin datos y nunca en caché.
 */
export async function GET() {
  await connection();
  return NextResponse.json(
    { version: VERSION_APP },
    { headers: { "Cache-Control": "no-store, max-age=0" } },
  );
}

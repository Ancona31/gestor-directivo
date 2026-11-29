import { connection, NextResponse } from "next/server";
import { CABECERAS_SIN_RASTRO } from "@/lib/acceso/canje";
import { estadoHttp, registrarUsoLector } from "@/lib/servidor/cartilla";
import { dependenciasDelLector } from "@/lib/servidor/cartilla-dependencias";

/**
 * Registro del uso del lector local (el OCR corre en el navegador; aquí no llega la foto ni lo
 * leído). Exige sesión del personal o del jefe y frena por dispositivo. Responde 204 si se
 * puede leer; si no, el código y un mensaje para la persona.
 */
export async function POST() {
  await connection();
  try {
    const negado = await registrarUsoLector(await dependenciasDelLector());
    if (!negado) return new NextResponse(null, { status: 204, headers: CABECERAS_SIN_RASTRO });
    return NextResponse.json(negado, { status: estadoHttp(negado), headers: CABECERAS_SIN_RASTRO });
  } catch {
    // Sin detalle: puede faltar Supabase o la clave secreta en este entorno.
    return NextResponse.json(
      { ok: false, codigo: "servicio", mensaje: "No se pudo registrar el uso del lector." },
      { status: 502, headers: CABECERAS_SIN_RASTRO },
    );
  }
}

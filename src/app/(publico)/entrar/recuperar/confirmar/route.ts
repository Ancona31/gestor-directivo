import { NextResponse, type NextRequest } from "next/server";
import { respuestaSinCanje } from "@/lib/acceso/canje";
import { clienteServidor } from "@/lib/datos/servidor";
import { recuperacionActiva } from "@/lib/servidor/recuperacion";

/**
 * Enlace del correo de recuperación (apagado si RECUPERACION_POR_CORREO no es 1): abre la sesión
 * de recuperación y manda a poner la contraseña nueva. Requiere que la plantilla de correo de
 * Supabase use {{ .TokenHash }} con type=recovery hacia esta ruta.
 */
export async function GET(request: NextRequest) {
  const sinCanje = respuestaSinCanje(request);
  if (sinCanje) return sinCanje;
  const fuera = (ruta: string) =>
    NextResponse.redirect(new URL(ruta, request.nextUrl.origin), { status: 303 });
  if (!(await recuperacionActiva())) return fuera("/entrar/recuperar");
  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  if (!tokenHash) return fuera("/entrar/recuperar");
  const cliente = await clienteServidor();
  const { error } = await cliente.auth.verifyOtp({ type: "recovery", token_hash: tokenHash });
  return fuera(error ? "/entrar/recuperar" : "/entrar/recuperar/nueva");
}

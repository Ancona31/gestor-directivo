import { NextResponse, type NextRequest } from "next/server";
import {
  esRutaJefatura,
  esRutaPersonal,
  RUTA_ENTRAR_JEFE,
  RUTA_SIN_ACCESO,
} from "@/lib/acceso/canje";
import { clienteConCookies } from "@/lib/datos/cookies";
import { jefeVigente, sesionVigente } from "@/lib/datos/sesion";

/**
 * Antes de cada página: refresca la sesión de Supabase (escribe las cookies renovadas) y,
 * en las rutas de (personal), exige una sesión de dispositivo vigente o la cuenta del jefe. Sin
 * ninguna, a la página genérica "pide el enlace a tu jefe de servicio". Las pantallas de la
 * jefatura exigen la cuenta del jefe; sin ella, a la entrada con correo y contraseña. Es una
 * comprobación optimista: las páginas vuelven a validar y la RLS es la barrera real.
 */
export async function proxy(request: NextRequest) {
  let respuesta = NextResponse.next({ request });

  const ruta = request.nextUrl.pathname;
  // Sin Supabase configurado (p. ej. la prueba de humo) solo pasa lo público.
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    if (esRutaJefatura(ruta)) return redirigir(request, RUTA_ENTRAR_JEFE);
    return esRutaPersonal(ruta) ? redirigir(request, RUTA_SIN_ACCESO) : respuesta;
  }

  const cliente = clienteConCookies(
    {
      leer: () => request.cookies.getAll(),
      escribir: (cookies, cabeceras) => {
        for (const { name, value } of cookies) request.cookies.set(name, value);
        respuesta = NextResponse.next({ request });
        for (const { name, value, options } of cookies) respuesta.cookies.set(name, value, options);
        for (const [nombre, valor] of Object.entries(cabeceras))
          respuesta.headers.set(nombre, valor);
      },
    },
    request.headers,
  );

  if (esRutaJefatura(ruta)) {
    // Sin cuenta de jefe: a la entrada, sin cerrar la sesión del dispositivo que hubiera.
    const jefe = await jefeVigente(cliente).catch(() => null);
    if (jefe) return respuesta;
    const fuera = redirigir(request, `${RUTA_ENTRAR_JEFE}?siguiente=${encodeURIComponent(ruta)}`);
    for (const cookie of respuesta.cookies.getAll()) fuera.cookies.set(cookie);
    return fuera;
  }

  if (!esRutaPersonal(ruta)) {
    // Solo refresca (si hay sesión) para que los Server Components la lean vigente.
    await cliente.auth.getClaims();
    return respuesta;
  }

  const sesion = await sesionVigente(cliente).catch(() => null);
  // El jefe con su cuenta también usa las pantallas del personal (censo).
  if (!sesion && (await jefeVigente(cliente).catch(() => null))) return respuesta;
  if (!sesion) {
    // Revocada o inexistente: se limpian las cookies locales para no reintentar con ellas.
    await cliente.auth.signOut({ scope: "local" }).catch(() => undefined);
    const fuera = redirigir(request, RUTA_SIN_ACCESO);
    for (const cookie of respuesta.cookies.getAll()) fuera.cookies.set(cookie);
    return fuera;
  }
  return respuesta;
}

/**
 * El proxy exige Location absoluta. Se arma con el Host por el que llegó el navegador (no con
 * request.url, que Next normaliza a "localhost"), para que vuelva al mismo origen.
 */
function redirigir(request: NextRequest, destino: string) {
  const origen = `${request.nextUrl.protocol}//${request.headers.get("host") ?? request.nextUrl.host}`;
  const respuesta = NextResponse.redirect(new URL(destino, origen), 303);
  respuesta.headers.set("Cache-Control", "private, no-store");
  return respuesta;
}

export const config = {
  matcher: [
    // Todo menos estáticos, imágenes, la API, el canje (/e/…, hace su propio manejo) y
    // archivos con extensión.
    "/((?!_next/static|_next/image|api/|e/|favicon.ico|.*\\.[a-zA-Z0-9]+$).*)",
  ],
};

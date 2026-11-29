import { NextResponse, type NextRequest } from "next/server";
import { esRutaPersonal, RUTA_SIN_ACCESO } from "@/lib/acceso/canje";
import { clienteConCookies } from "@/lib/datos/cookies";
import { sesionVigente } from "@/lib/datos/sesion";

/**
 * Antes de cada página: refresca la sesión de Supabase (escribe las cookies renovadas) y,
 * en las rutas de (personal), exige una sesión de dispositivo vigente. Sin ella, a la página
 * genérica "pide el enlace a tu jefe de servicio". Es una comprobación optimista: las
 * páginas vuelven a validar y la RLS es la barrera real.
 */
export async function proxy(request: NextRequest) {
  let respuesta = NextResponse.next({ request });

  // Sin Supabase configurado (p. ej. la prueba de humo) solo pasa lo público.
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    return esRutaPersonal(request.nextUrl.pathname) ? sinAcceso(request) : respuesta;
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

  if (!esRutaPersonal(request.nextUrl.pathname)) {
    // Solo refresca (si hay sesión) para que los Server Components la lean vigente.
    await cliente.auth.getClaims();
    return respuesta;
  }

  const sesion = await sesionVigente(cliente).catch(() => null);
  if (!sesion) {
    // Revocada o inexistente: se limpian las cookies locales para no reintentar con ellas.
    await cliente.auth.signOut({ scope: "local" }).catch(() => undefined);
    const fuera = sinAcceso(request);
    for (const cookie of respuesta.cookies.getAll()) fuera.cookies.set(cookie);
    return fuera;
  }
  return respuesta;
}

/**
 * El proxy exige Location absoluta. Se arma con el Host por el que llegó el navegador (no con
 * request.url, que Next normaliza a "localhost"), para que vuelva al mismo origen.
 */
function sinAcceso(request: NextRequest) {
  const origen = `${request.nextUrl.protocol}//${request.headers.get("host") ?? request.nextUrl.host}`;
  const respuesta = NextResponse.redirect(new URL(RUTA_SIN_ACCESO, origen), 303);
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

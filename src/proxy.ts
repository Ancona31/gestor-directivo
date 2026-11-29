import { NextResponse, type NextRequest } from "next/server";
import {
  esRutaJefatura,
  esRutaPersonal,
  RUTA_DESBLOQUEAR,
  RUTA_ENTRAR_JEFE,
  RUTA_PROTEGER,
  RUTA_SIN_ACCESO,
  rutaDeAcceso,
} from "@/lib/acceso/canje";
import { clienteConCookies } from "@/lib/datos/cookies";
import { estadoCuenta, estadoDispositivo, jefeVigente, pasoDeCuenta } from "@/lib/datos/sesion";

/**
 * Antes de cada página: refresca la sesión de Supabase (escribe las cookies renovadas) y,
 * en las rutas de (personal), lee el estado del dispositivo (vigente, bloqueado o cerrado; marca
 * actividad) y manda a desbloquear o a proteger el dispositivo cuando toca. Además,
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

  const conCookies = (fuera: NextResponse) => {
    for (const cookie of respuesta.cookies.getAll()) fuera.cookies.set(cookie);
    return fuera;
  };

  if (esRutaJefatura(ruta)) {
    // Sin cuenta de jefe: a la entrada, sin cerrar la sesión del dispositivo que hubiera. Una
    // cuenta que entró con contraseña pero aún no pasa su huella o cara: a su segundo factor.
    const jefe = await jefeVigente(cliente).catch(() => null);
    if (jefe) return respuesta;
    const cuenta = await estadoCuenta(cliente).catch(() => null);
    const paso = cuenta ? pasoDeCuenta(cuenta) : null;
    return conCookies(
      redirigir(request, `${paso ?? RUTA_ENTRAR_JEFE}?siguiente=${encodeURIComponent(ruta)}`),
    );
  }

  if (!esRutaPersonal(ruta)) {
    // Solo refresca (si hay sesión) para que los Server Components la lean vigente.
    await cliente.auth.getClaims();
    return respuesta;
  }

  // Estado del dispositivo (0080–0081); marca actividad si está vigente.
  const dispositivo = await estadoDispositivo(cliente).catch(() => null);
  if (!dispositivo) {
    // El jefe con su cuenta también usa las pantallas del personal (censo).
    if (!rutaDeAcceso(ruta) && (await jefeVigente(cliente).catch(() => null))) return respuesta;
  }
  if (!dispositivo || dispositivo.estado === "cerrada") {
    // Revocada, vencida o inexistente: se limpian las cookies locales para no reintentar con ellas.
    await cliente.auth.signOut({ scope: "local" }).catch(() => undefined);
    return conCookies(redirigir(request, RUTA_SIN_ACCESO));
  }
  const conNombre = dispositivo.ambito === "personal" || dispositivo.ambito === "quirofano";
  if (conNombre && dispositivo.estado === "bloqueada") {
    // Bloqueado de verdad en la base: solo la pantalla de desbloqueo.
    if (ruta === RUTA_DESBLOQUEAR) return respuesta;
    return conCookies(
      redirigir(request, `${RUTA_DESBLOQUEAR}?siguiente=${encodeURIComponent(ruta)}`),
    );
  }
  if (
    dispositivo.nombreFijo &&
    !dispositivo.tienePasskey &&
    !dispositivo.tienePin &&
    ruta !== RUTA_PROTEGER
  ) {
    // Dispositivo personal recién dado de alta: primero su huella, cara o PIN.
    return conCookies(redirigir(request, RUTA_PROTEGER));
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

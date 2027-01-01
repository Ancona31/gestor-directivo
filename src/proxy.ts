import { NextResponse, type NextRequest } from "next/server";
import {
  CABECERAS_SIN_MARCO,
  CABECERAS_SIN_RASTRO,
  destinoDePortada,
  destinoTrasCanje,
  esRutaJefatura,
  esRutaPersonal,
  RUTA_BIENVENIDA,
  RUTA_DESBLOQUEAR,
  RUTA_ENTRADA,
  RUTA_ENTRAR_JEFE,
  RUTA_JEFATURA,
  RUTA_PORTADA,
  RUTA_PROTEGER,
  RUTA_SIN_ACCESO,
  rutaDeAcceso,
} from "@/lib/acceso/canje";
import { PAGINA_SIN_COMPROBAR, TEXTO_SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { COOKIE_HOSPITAL, esRutaSinRastro } from "@/lib/acceso/rutas-acceso";
import { porSinSesion } from "@/lib/acceso/sin-sesion";
import { destinoDeLaColegiada, esRutaColegiada, RUTA_COLEGIADA } from "@/lib/acceso/colegiada";
import { esRutaProgramacionPublica } from "@/lib/dominio/quirofano/acta-colegiada";
import { esRutaTele } from "@/lib/dominio/atencion";
import { esRutaPaciente } from "@/lib/dominio/atencion-paciente";
import { esRutaDiaPublico } from "@/lib/dominio/quirofano/mesa/enlace-dia";
import { destinoDelProveedor, esRutaProveedor } from "@/lib/acceso/proveedor";
import { clienteConCookies, type CookieAEscribir } from "@/lib/datos/cookies";
import {
  COOKIE_PERSONA,
  OPCIONES_COOKIE_PERSONA,
  quienEntro,
  SIN_NOMBRE,
} from "@/lib/navegacion/pestana";
import { resumenDePersona } from "@/lib/servidor/persona-pestana";
import { demostracionesDisponibles, esRutaDeDemostracion } from "@/lib/demostraciones";
import { RUTA_PRIMER_ARRANQUE, RUTA_RECUPERAR_JEFE } from "@/lib/acceso/reglas-primer-arranque";
import {
  primerArranqueDisponible,
  recuperacionJefeDisponible,
} from "@/lib/servidor/primer-arranque-disponible";
import {
  CABECERA_ZONA,
  estadoCuenta,
  estadoDispositivo,
  jefeVigente,
  pasoDeCuenta,
  sesionVigente,
  usoSegundoFactor,
  type EstadoDispositivo,
} from "@/lib/datos/sesion";
import {
  COOKIE_APARIENCIA,
  deFilaBase,
  leerApariencia,
  OPCIONES_COOKIE_APARIENCIA,
  serializarApariencia,
} from "@/lib/apariencia/apariencia";

/**
 * Antes de cada página: refresca la sesión de Supabase (escribe las cookies renovadas) y,
 * en las rutas de (personal), lee el estado del dispositivo (vigente, bloqueado o cerrado; al abrir
 * una pantalla, marca actividad) y manda a desbloquear o a proteger el dispositivo cuando toca. Además,
 * en las rutas de (personal), exige una sesión de dispositivo vigente o la cuenta del jefe. Sin
 * ninguna, a la página genérica "pide el enlace a tu jefe de servicio". Las pantallas de la
 * jefatura exigen la cuenta del jefe; sin ella, a la entrada con correo y contraseña. Es una
 * comprobación optimista: las páginas vuelven a validar y la RLS es la barrera real.
 *
 * «No hay sesión» no es «no pude leerla»: si la lectura de quién es falla, nadie pasa y nadie
 * pierde su sesión; responde 503 con «Reintentar» (sinComprobar), sin tocar cookies.
 *
 * Cookies de sesión (carrera al reabrir el enlace): el navegador aplica cualquier Set-Cookie que
 * le llegue, aunque venga de una precarga que salió ANTES de reabrir el enlace. Por eso el proxy
 * nunca borra la sesión y solo devuelve las cookies renovadas cuando la base confirma, en esta
 * misma petición, que esa sesión sigue siendo usable (dispositivo vigente o bloqueado, o cuenta
 * del jefe). Una petición tardía con la sesión anterior (ya cerrada por el canje) se responde sin
 * tocar cookies, así no puede pisar la sesión nueva. Ver docs/estado/reportes/f1-arreglo-acceso.md.
 *
 * La zona horaria de la unidad viene en esas mismas lecturas y sigue a la pantalla en CABECERA_ZONA.
 *
 * Las pantallas de acceso (esRutaSinRastro) salen siempre sin caché compartida y sin Referer
 * (CABECERAS_SIN_RASTRO): ni la dirección del hospital ni un código viajan a otro sitio.
 */
export async function proxy(request: NextRequest) {
  const respuesta = await decidir(request).catch((e: unknown) => {
    if (e instanceof LecturaFallida) return sinComprobar(request);
    throw e;
  });
  // Los enlaces públicos (sin sesión) también van sin caché, sin Referer y fuera de buscadores: el de
  // la programación de la semana (E4C), el de la programación oficial (1394) y la tele de turnos (1432).
  if (
    esRutaSinRastro(request.nextUrl.pathname) ||
    esRutaProgramacionPublica(request.nextUrl.pathname) ||
    esRutaDiaPublico(request.nextUrl.pathname) ||
    esRutaTele(request.nextUrl.pathname) ||
    esRutaPaciente(request.nextUrl.pathname)
  )
    for (const [nombre, valor] of Object.entries(CABECERAS_SIN_RASTRO))
      respuesta.headers.set(nombre, valor);
  // Solo se abren como página, nunca dentro de otra.
  if (
    esRutaDiaPublico(request.nextUrl.pathname) ||
    esRutaProgramacionPublica(request.nextUrl.pathname) ||
    esRutaTele(request.nextUrl.pathname) ||
    esRutaPaciente(request.nextUrl.pathname)
  )
    for (const [nombre, valor] of Object.entries(CABECERAS_SIN_MARCO))
      respuesta.headers.set(nombre, valor);
  return respuesta;
}

/** No se pudo leer quién es: ni «sin sesión» ni «adelante». */
class LecturaFallida extends Error {}

/** Una lectura de identidad del proxy: si falla, la petición se detiene (nunca cuenta como null). */
async function leer<T>(lectura: Promise<T>): Promise<T> {
  try {
    return await lectura;
  } catch (e) {
    console.error("proxy: no se pudo comprobar el acceso", e);
    throw new LecturaFallida("No se pudo comprobar el acceso", { cause: e });
  }
}

/**
 * 503 sin dejar pasar, sin redirigir y sin tocar cookies, igual para todos los tipos de acceso (no
 * se sabe de quién es la petición, así que no nombra ninguna pantalla). Al abrir una página, un
 * aviso con «Reintentar» en la misma dirección. A una acción del servidor, texto llano exacto
 * (`text/plain`): React lo entrega como el error de la acción y la pantalla que la llamó lo atiende
 * como cualquier falla, con lo escrito en su sitio. A una navegación de React (RSC), igual: el
 * navegador pasa a carga completa y muestra el aviso.
 */
function sinComprobar(request: NextRequest): NextResponse {
  const pagina = esDocumento(request);
  return new NextResponse(pagina ? PAGINA_SIN_COMPROBAR : TEXTO_SIN_COMPROBAR, {
    status: 503,
    headers: {
      ...CABECERAS_SIN_RASTRO,
      "Cache-Control": "private, no-store",
      "Content-Type": pagina ? "text/html; charset=utf-8" : "text/plain",
    },
  });
}

async function decidir(request: NextRequest): Promise<NextResponse> {
  request.headers.delete(CABECERA_ZONA);
  let respuesta = NextResponse.next({ request });

  const ruta = request.nextUrl.pathname;
  // Primer arranque (0091): sin INSTALACION_CODIGO o ya instalado, /instalar no existe (404 de
  // verdad: la página va en streaming y su notFound() ya no podría cambiar el código HTTP).
  if (ruta === RUTA_PRIMER_ARRANQUE && !(await primerArranqueDisponible())) {
    return NextResponse.rewrite(new URL("/_sin-instalacion", request.url));
  }
  // Demostraciones con datos ficticios (/muestra…): en producción no existen (404 de verdad).
  // Las de /api/pdf/demo no pasan por aquí (el matcher deja fuera la API): lo revisa cada ruta.
  if (esRutaDeDemostracion(ruta) && !demostracionesDisponibles()) {
    return NextResponse.rewrite(new URL("/_sin-demostracion", request.url));
  }
  // Recuperación de emergencia del jefe (0091): igual, sin RECUPERACION_CODIGO o ya usado, 404.
  if (ruta === RUTA_RECUPERAR_JEFE && !(await recuperacionJefeDisponible())) {
    return NextResponse.rewrite(new URL("/_sin-recuperacion", request.url));
  }
  // Sin Supabase configurado (p. ej. la prueba de humo) solo pasa lo público.
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    if (esRutaJefatura(ruta) || ruta === RUTA_PORTADA) return redirigir(request, RUTA_ENTRAR_JEFE);
    return esRutaPersonal(ruta) ? redirigir(request, RUTA_SIN_ACCESO) : respuesta;
  }

  // Lo que Supabase quiere escribir se guarda aparte y solo sale con `conSesion` (ver arriba).
  // La petición sí ve la sesión renovada, para que las páginas la lean vigente.
  let pendientes: { cookies: CookieAEscribir[]; cabeceras: Record<string, string> } | null = null;
  const cliente = clienteConCookies(
    {
      leer: () => request.cookies.getAll(),
      escribir: (cookies, cabeceras) => {
        for (const { name, value } of cookies) request.cookies.set(name, value);
        respuesta = NextResponse.next({ request });
        pendientes = { cookies, cabeceras };
      },
    },
    request.headers,
  );

  /** Lee quién es y deja la zona de su unidad en la petición, para las pantallas. */
  const leerConZona = async <T extends { zonaHoraria: string }>(lectura: Promise<T | null>) => {
    const quien = await leer(lectura);
    if (quien) {
      request.headers.set(CABECERA_ZONA, quien.zonaHoraria);
      respuesta = NextResponse.next({ request });
    }
    return quien;
  };

  /** La sesión de esta petición sigue siendo la del navegador: se devuelven sus cookies. */
  const conSesion = (fuera: NextResponse) => {
    if (pendientes) {
      for (const { name, value, options } of pendientes.cookies)
        fuera.cookies.set(name, value, options);
      for (const [nombre, valor] of Object.entries(pendientes.cabeceras))
        fuera.headers.set(nombre, valor);
    }
    return fuera;
  };
  /** Sesión ya no usable (cerrada, reemplazada, inexistente): no se toca ninguna cookie. */
  const sinTocarSesion = (fuera: NextResponse) => {
    fuera.headers.set("Cache-Control", "private, no-store");
    return fuera;
  };
  /** Además, no hay nadie: la pestaña ya no enseña lo guardado (lib/navegacion/pestana.ts). */
  const sinNadie = (fuera: NextResponse) => {
    if (request.cookies.has(COOKIE_PERSONA) && !request.headers.has("next-router-prefetch"))
      fuera.cookies.delete(COOKIE_PERSONA);
    return sinTocarSesion(fuera);
  };
  /**
   * Pantalla con sesión usable que se va a mostrar: sesión renovada, apariencia al día y de quién es
   * la pestaña (`dispositivo` o el id de la persona de la cuenta).
   */
  const listo = async (fuera: NextResponse, quien: EstadoDispositivo | string) =>
    conSesion(
      conPersona(
        request,
        await conApariencia(request, cliente, fuera),
        typeof quien !== "string" &&
          !quien.nombreFijo &&
          (!quien.compartida || (quien.estado === "vigente" && !seSabeQuienEntro(request))) &&
          !request.headers.has("next-router-prefetch")
          ? // Equipo donde se elige el nombre, sin PIN, o la computadora del piso si el navegador ya no
            // sabe quién la abrió: su estado no dice quién es.
            ((await leer(sesionVigente(cliente)))?.personal_declarado_id ?? quien)
          : quien,
      ),
    );

  // Acciones del servidor (POST con la cabecera Next-Action): NUNCA se redirigen. El navegador
  // sigue la redirección y la acción recibe la página de destino en vez de su respuesta: la
  // pantalla queda en "no se pudo cargar" o la acción devuelve nada y no se muestra ningún error
  // (prueba de Ángel en staging: "Desbloquear" de una sesión ya reemplazada, y guardar con la
  // sesión bloqueada). Cada acción valida la sesión por su cuenta y lo dice (sesión vencida,
  // sin permiso); la barrera real sigue siendo la base.
  const esAccion = request.method === "POST" && request.headers.has("next-action");
  // Precargas que Next o el navegador hacen por su cuenta: no son uso (0216).
  const precarga =
    request.headers.has("next-router-prefetch") ||
    request.headers.get("sec-purpose")?.includes("prefetch") === true ||
    request.headers.get("purpose") === "prefetch";
  // Ventana del segundo factor del jefe (0603): 12 h desde el último uso. Cada carga de página
  // del jefe cuenta como uso (la base escribe como mucho cada 5 min); los toques a media
  // pantalla los registra el latido (/api/actividad). Las precargas y las acciones no.
  const marcarUsoJefe = async () => {
    if (!precarga && esDocumento(request))
      await usoSegundoFactor(cliente, { renovar: true }).catch(() => null);
  };
  /** Volver a esta misma pantalla (con su consulta) tras confirmar. */
  const aqui = encodeURIComponent(ruta + request.nextUrl.search);

  // Portada (y start_url de la app instalada): sin contenido propio; cada quien a su pantalla
  // (punto 36 del 2-dic). Solo lee: no marca actividad del dispositivo.
  if (ruta === RUTA_PORTADA && !esAccion) {
    const jefe = await leerConZona(jefeVigente(cliente));
    const cuenta = jefe ? null : await leerConZona(estadoCuenta(cliente));
    const pasoCuenta = cuenta ? pasoDeCuenta(cuenta) : null;
    const dispositivo = jefe || pasoCuenta ? null : await leerConZona(estadoDispositivo(cliente));
    const destino = destinoDePortada({
      jefe: Boolean(jefe),
      pasoCuenta,
      moderador: cuenta?.grupo === "moderador",
      dispositivo,
      // Este equipo ya abrió la dirección de su hospital (/h/<código>): a su entrada.
      hospitalRecordado: request.cookies.has(COOKIE_HOSPITAL),
    });
    const fuera = redirigir(request, destino);
    const usable = jefe || cuenta || (dispositivo && dispositivo.estado !== "cerrada");
    return usable ? conSesion(fuera) : sinNadie(fuera);
  }

  if (esRutaJefatura(ruta)) {
    if (esAccion) {
      const jefe = await leerConZona(jefeVigente(cliente));
      const cuenta = jefe ? null : await leerConZona(estadoCuenta(cliente));
      return jefe || cuenta ? conSesion(respuesta) : sinTocarSesion(respuesta);
    }
    // Sin cuenta de jefe: a la entrada, sin cerrar la sesión del dispositivo que hubiera. Una
    // cuenta que entró con contraseña pero aún no pasa su huella o cara: a su segundo factor.
    const jefe = await leerConZona(jefeVigente(cliente));
    if (jefe) {
      await marcarUsoJefe();
      return listo(respuesta, jefe.id);
    }
    const cuenta = await leerConZona(estadoCuenta(cliente));
    const paso = cuenta ? pasoDeCuenta(cuenta) : null;
    // Colegiada (0810): el moderador sin jefatura no tiene jefatura; a su pantalla.
    if (cuenta?.grupo === "moderador" && !paso)
      return conSesion(redirigir(request, RUTA_COLEGIADA));
    const entrada = `${paso ?? RUTA_ENTRAR_JEFE}?siguiente=${aqui}`;
    // Una cuenta con contraseña (aún sin segundo factor) sí conserva su sesión renovada.
    if (cuenta) return conSesion(redirigir(request, entrada));
    // Un dispositivo del personal sigue con la suya; una cuenta que ya no es de nadie, no.
    const claims = (await cliente.auth.getClaims()).data?.claims;
    return claims?.is_anonymous
      ? sinTocarSesion(redirigir(request, entrada))
      : sinNadie(redirigir(request, porSinSesion(entrada)));
  }

  // La entrada del hospital en el teléfono de alguien que ya entró: a su pantalla (el bloqueo lo
  // resuelve después /desbloquear), salvo «No soy yo» (?otra=1). Solo en la carga de la página:
  // al entrar, la acción deja la sesión nueva y la pantalla sigue con «Listo».
  if (
    ruta === RUTA_ENTRADA &&
    esDocumento(request) &&
    request.nextUrl.searchParams.get("otra") !== "1"
  ) {
    const d = await estadoDispositivo(cliente).catch(() => null);
    if (d?.nombreFijo && !d.compartida && d.estado !== "cerrada")
      return conSesion(redirigir(request, destinoTrasCanje(d.ambito, d.personaId)));
  }

  if (!esRutaPersonal(ruta)) {
    // Solo refresca (si hay sesión) para que los Server Components la lean vigente. Las cuentas
    // con contraseña guardan lo renovado; un dispositivo (sesión anónima) lo renovará en su
    // siguiente pantalla del personal, donde se comprueba que siga vigente.
    const { data } = await cliente.auth.getClaims().catch(() => ({ data: null }));
    return data?.claims && !data.claims.is_anonymous
      ? conSesion(respuesta)
      : sinTocarSesion(respuesta);
  }

  // Estado del dispositivo (0080–0081). Solo el uso real de la persona cuenta como actividad: aquí,
  // abrir una pantalla (la carga de la página). Las precargas, las navegaciones y recargas de React
  // (RSC: también las piden los sondeos y el en vivo) y las acciones solo leen; el toque, la tecla o
  // el desplazamiento que hubo detrás ya los avisó el latido (POST /api/actividad). Las pantallas de
  // acceso (desbloquear, proteger, bienvenida) tampoco cuentan por abrirse.
  const marcar = esDocumento(request) && !precarga && !rutaDeAcceso(ruta);
  const dispositivo = await leerConZona(estadoDispositivo(cliente, { marcar }));

  // ── Colegiada (0810; plan técnico de Acceso §8): bloque aislado ──────────────────────────────
  // Una sesión de la colegiada (ámbito 'colegiada') solo abre /colegiada, /bienvenida (su PIN) y
  // /desbloquear: toda otra pantalla del personal (todo Piso) la manda a /colegiada. La cuenta del
  // moderador sin jefatura entra a /colegiada como el jefe a la jefatura (su mismo segundo factor)
  // y, en cualquier otra pantalla del personal, va a /colegiada. La base es la barrera real: para
  // ellos app.servicio_id() es nulo y no leen nada de Piso.
  if (dispositivo?.ambito === "colegiada" && dispositivo.estado !== "cerrada") {
    if (esAccion) return conSesion(respuesta);
    const destino = destinoDeLaColegiada(ruta, dispositivo);
    return destino ? conSesion(redirigir(request, destino)) : listo(respuesta, dispositivo);
  }
  // ── Proveedor de material (0819; plan técnico de Acceso §9.2): bloque aislado ──────────────────
  // Una sesión de proveedor (ámbito 'proveedor') solo abre /proveedor, /mi-acceso, /bienvenida (su
  // PIN) y /desbloquear: toda otra pantalla del personal (Piso, la colegiada) la manda a
  // /proveedor. Y nadie más abre /proveedor: cada quien va a su pantalla. La base es la barrera
  // real: para él app.servicio_id() es nulo y no lee nada de Piso ni de la colegiada.
  if (dispositivo?.ambito === "proveedor" && dispositivo.estado !== "cerrada") {
    if (esAccion) return conSesion(respuesta);
    const destino = destinoDelProveedor(ruta, dispositivo);
    return destino ? conSesion(redirigir(request, destino)) : listo(respuesta, dispositivo);
  }
  if (esRutaProveedor(ruta) && !esAccion) {
    if (dispositivo && dispositivo.estado !== "cerrada")
      return conSesion(
        redirigir(request, destinoTrasCanje(dispositivo.ambito, dispositivo.personaId)),
      );
    if (await leerConZona(jefeVigente(cliente)))
      return conSesion(redirigir(request, RUTA_JEFATURA));
    const cuenta = await leerConZona(estadoCuenta(cliente));
    if (cuenta) {
      const suya = cuenta.grupo === "moderador" ? RUTA_COLEGIADA : RUTA_JEFATURA;
      const paso = pasoDeCuenta(cuenta);
      return conSesion(
        redirigir(request, paso ? `${paso}?siguiente=${encodeURIComponent(suya)}` : suya),
      );
    }
    return sinNadie(redirigir(request, porSinSesion(RUTA_SIN_ACCESO)));
  }
  if (!dispositivo && !esAccion && esRutaColegiada(ruta)) {
    const jefe = await leerConZona(jefeVigente(cliente));
    const cuenta = jefe ? null : await leerConZona(estadoCuenta(cliente));
    if (cuenta?.grupo === "moderador") {
      const paso = pasoDeCuenta(cuenta);
      if (paso) return conSesion(redirigir(request, `${paso}?siguiente=${aqui}`));
      await marcarUsoJefe();
      return listo(respuesta, cuenta.personaId);
    }
  }
  if (!dispositivo && !rutaDeAcceso(ruta)) {
    // El jefe con su cuenta también usa las pantallas del personal (censo).
    const jefe = await leerConZona(jefeVigente(cliente));
    if (jefe) {
      if (!esAccion) await marcarUsoJefe();
      return listo(respuesta, jefe.id);
    }
    // Su cuenta con contraseña cuya confirmación venció (12 h sin uso o el tope de 7 días): a
    // confirmar y de vuelta aquí, como en la jefatura (antes caía en «sin acceso», que habla del
    // enlace del servicio). Una acción en vuelo no se redirige: conserva su sesión y la propia
    // acción falla por permisos; la pantalla ya lo previó (VigiladorCuenta).
    const cuenta = await leerConZona(estadoCuenta(cliente));
    if (cuenta && esAccion) return conSesion(respuesta);
    const paso = cuenta ? pasoDeCuenta(cuenta) : null;
    if (paso) return conSesion(redirigir(request, `${paso}?siguiente=${aqui}`));
    // Colegiada (0810): el moderador sin jefatura no usa Piso; a su pantalla.
    if (cuenta?.grupo === "moderador") return conSesion(redirigir(request, RUTA_COLEGIADA));
    // Confirmó su PIN o huella entre las dos lecturas: sigue siendo quien estaba.
    const yaConfirmo = cuenta ? await leer(jefeVigente(cliente)) : null;
    if (yaConfirmo) {
      await marcarUsoJefe();
      return listo(respuesta, yaConfirmo.id);
    }
  }
  if (esAccion) {
    // Sin redirigir (ver arriba); las cookies solo si la sesión sigue siendo usable.
    if (dispositivo && dispositivo.estado !== "cerrada") return conSesion(respuesta);
    return (await leerConZona(jefeVigente(cliente)))
      ? conSesion(respuesta)
      : sinTocarSesion(respuesta);
  }
  if (!dispositivo || dispositivo.estado === "cerrada") {
    // Revocada, vencida, reemplazada al reabrir el enlace o inexistente. NO se borran las cookies:
    // si esta petición es una precarga tardía con la sesión anterior, borrarlas (o reescribirlas)
    // pisaría la sesión nueva que el navegador ya tiene. Las cookies viejas no sirven de nada.
    return sinNadie(redirigir(request, porSinSesion(RUTA_SIN_ACCESO)));
  }
  const conNombre = dispositivo.ambito === "personal" || dispositivo.ambito === "quirofano";
  if (conNombre && (dispositivo.estado === "bloqueada" || dispositivo.estado === "requiere_pin")) {
    // Bloqueado de verdad en la base (o, tras 30 días sin entrar, solo con su PIN: 0803): solo la
    // pantalla de desbloqueo.
    if (ruta === RUTA_DESBLOQUEAR) return listo(respuesta, dispositivo);
    return conSesion(
      redirigir(request, `${RUTA_DESBLOQUEAR}?siguiente=${encodeURIComponent(ruta)}`),
    );
  }
  if (dispositivo.estado === "por_empezar" || (dispositivo.porPersona && !dispositivo.tienePin6)) {
    // Antes de su primer día (1434) solo crea su PIN y ve cuándo entra. Acceso nuevo (0803–0811) sin PIN de 6 todavía (primer ingreso con el código de su hoja, o
    // su PIN se apagó): primero lo crea.
    if (ruta === RUTA_BIENVENIDA) return listo(respuesta, dispositivo);
    return conSesion(redirigir(request, RUTA_BIENVENIDA));
  }
  // ── Acceso, foto y transición (0808, 0809) ──
  // El residente del acceso nuevo sin foto vigente (no la puso o se la quitaron) vuelve a «Tu
  // foto». Solo en la carga de una página: no en las navegaciones de React ni en las precargas.
  if (
    dispositivo.porPersona &&
    ruta !== RUTA_BIENVENIDA &&
    !precarga &&
    esDocumento(request) &&
    (await faltaFotoObligatoria(cliente))
  )
    return conSesion(redirigir(request, RUTA_BIENVENIDA));
  // El teléfono que abrió su enlace de antes crea ahí su PIN (antes que /proteger); la página
  // decide si le toca y, si no, lo manda a su pantalla.
  if (ruta === RUTA_BIENVENIDA && dispositivo.nombreFijo && !dispositivo.compartida)
    return listo(respuesta, dispositivo);
  // ── Fin del bloque de foto y transición ──
  if (
    dispositivo.nombreFijo &&
    !dispositivo.porPersona &&
    !dispositivo.tienePasskey &&
    !dispositivo.tienePin &&
    ruta !== RUTA_PROTEGER
  ) {
    // Dispositivo personal recién dado de alta: primero su huella, cara o PIN.
    return conSesion(redirigir(request, RUTA_PROTEGER));
  }
  return listo(respuesta, dispositivo);
}

/**
 * Apariencia por persona (0130) sin parpadeo: en cada carga completa de una pantalla con sesión,
 * la base dice cuál toca (la de la persona, o la de fábrica en la computadora compartida del
 * piso) y, si la cookie espejo de este navegador no coincide (la cambió en otro dispositivo, o
 * es la de quien usó antes este navegador), se reescribe en ESTA respuesta. El guion del <head>
 * la lee al analizar el HTML, antes del primer pintado. Las navegaciones dentro de la app (RSC,
 * precargas) no preguntan: la apariencia ya está puesta en <html>. Si la base no contesta, se
 * deja la cookie como está.
 */
async function conApariencia(
  request: NextRequest,
  cliente: ReturnType<typeof clienteConCookies>,
  fuera: NextResponse,
): Promise<NextResponse> {
  if (!esDocumento(request)) return fuera;
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_mi_apariencia")
    .then(
      (r) => r,
      () => ({ data: null, error: true }),
    );
  if (error || !data?.[0]) return fuera;
  const valor = serializarApariencia(deFilaBase(data[0]));
  const actual = request.cookies.get(COOKIE_APARIENCIA)?.value;
  if (!actual || serializarApariencia(leerApariencia(actual)) !== valor) {
    fuera.cookies.set(COOKIE_APARIENCIA, valor, OPCIONES_COOKIE_APARIENCIA);
  }
  return fuera;
}

/** ¿La cookie dice quién abrió la computadora del piso? */
function seSabeQuienEntro(request: NextRequest): boolean {
  const quien = quienEntro(request.cookies.get(COOKIE_PERSONA)?.value);
  return quien !== null && quien !== SIN_NOMBRE;
}

/**
 * De quién es la pestaña (lib/navegacion/pestana.ts), con lo que ya se leyó. La computadora del piso
 * no dice aquí quién la abrió: lo anota el PIN, y no se le pisa; si ya abrió y su respuesta no llegó,
 * es de quien lo puso. Una precarga pudo salir antes de que
 * cambiara la persona: no lo dice.
 */
function conPersona(
  request: NextRequest,
  fuera: NextResponse,
  quien: EstadoDispositivo | string,
): NextResponse {
  if (request.headers.has("next-router-prefetch")) return fuera;
  const actual = request.cookies.get(COOKIE_PERSONA)?.value;
  const id = typeof quien === "string" ? quien : quien.personaId;
  const delPiso = !id && typeof quien !== "string" && quien.compartida;
  // Bloqueada: todavía no es de nadie.
  if (delPiso && quien.estado !== "vigente") return fuera;
  const valor = id ? resumenDePersona(id) : (delPiso && quienEntro(actual)) || SIN_NOMBRE;
  if (delPiso && actual === valor) return fuera;
  // En cada carga de página se renueva su plazo.
  if (esDocumento(request) || actual !== valor)
    fuera.cookies.set(COOKIE_PERSONA, valor, OPCIONES_COOKIE_PERSONA);
  return fuera;
}

/** Acceso, foto (0809): la persona de la sesión debe tener foto (residente) y no la tiene. */
async function faltaFotoObligatoria(cliente: ReturnType<typeof clienteConCookies>) {
  const { data, error } = await cliente
    .schema("app")
    .rpc("mi_foto")
    .then(
      (r) => r,
      () => ({ data: null, error: true }),
    );
  const fila = data?.[0];
  return !error && Boolean(fila?.obligatoria) && !fila?.ruta;
}

/**
 * Carga de página: pide HTML y no es una petición de React (RSC) ni una precarga. No se usa
 * Sec-Fetch-Dest: cuando el service worker (public/sw.js) reenvía la navegación, llega vacío.
 */
function esDocumento(request: NextRequest): boolean {
  return (
    request.method === "GET" &&
    (request.headers.get("accept") ?? "").includes("text/html") &&
    !request.headers.has("rsc") &&
    !request.headers.has("next-router-prefetch")
  );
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
    // Las pantallas con sesión, siempre, aunque su dirección lleve un punto: una por carpeta de
    // `(personal)` (lo cuida proxy.test.ts).
    "/(administrativo|bienvenida|censo|colegiada|configuracion|desbloquear|elige-nombre|hoy|inicio|jefatura|mas|mi-acceso|pendientes|proteger|proveedor|quirofano|tema)/:path*",
  ],
};

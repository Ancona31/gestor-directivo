import { after, NextResponse, type NextRequest } from "next/server";
import {
  ambitoConNombre,
  CABECERAS_SIN_RASTRO,
  destinoTrasCanje,
  ipDeCabeceras,
  LIMITE_CANJE,
  respuestaSinCanje,
  RUTA_BIENVENIDA,
  RUTA_DESBLOQUEAR,
  RUTA_SIN_ACCESO,
  tokenConFormaValida,
} from "@/lib/acceso/canje";
import { RUTA_ENLACE_APAGADO } from "@/lib/acceso/rutas-acceso";
import { leer, SIN_LEER, SIN_SABER } from "@/lib/acceso/sin-comprobar";
import { clienteConCookies, type CookieAEscribir } from "@/lib/datos/cookies";
import { sesionAnterior } from "@/lib/datos/acceso";
import { sesionVigente } from "@/lib/datos/sesion";
import { descartarCanje } from "@/lib/servidor/descartar-canje";
import { huellaEquipo } from "@/lib/servidor/equipo";
import {
  canjearEnlace,
  cerrarSesionAnterior,
  claveDeIntento,
  descartarUsuarioAnonimo,
  enlaceApagado,
  registrarIntento,
} from "@/lib/servidor/privilegiado/acceso";
import {
  apuntarLimiteDeAnonimos,
  codigoDeHospital,
  cookiesDelHospital,
  esRespuestaDeLimite,
} from "@/lib/servidor/privilegiado/entrada";

/** No se pudo comprobar: se dice, sin decir si el enlace existe. */
const RUTA_FALLA = `${RUTA_SIN_ACCESO}?motivo=${SIN_LEER}`;
/** El enlace pudo quedar usado: no se invita a repetir sin más. */
const RUTA_SIN_SABER = `${RUTA_SIN_ACCESO}?motivo=${SIN_SABER}`;

/**
 * Canje del enlace secreto (AUDITORIA §5.2): el enlace no es la llave, es el boleto para
 * obtenerla. Valida el token, crea una sesión anónima de Supabase para el dispositivo, la
 * registra con app.canjear_enlace y redirige a una URL limpia. El token nunca se registra,
 * no viaja en el Referer y la respuesta no se guarda en caché. Solo lo usa una persona al abrirlo
 * (respuestaSinCanje).
 */
export async function GET(request: NextRequest, contexto: RouteContext<"/e/[token]">) {
  const sinCanje = respuestaSinCanje(request);
  if (sinCanje) return sinCanje;
  const { token } = await contexto.params;
  const ip = ipDeCabeceras(request.headers);

  try {
    // El intento se cuenta en su propia llamada, antes de todo, para que un canje fallido
    // no lo deshaga (ver app.registrar_intento).
    const permitido = await registrarIntento(
      claveDeIntento("canjear_enlace", ip),
      LIMITE_CANJE.maximo,
      LIMITE_CANJE.ventanaSegundos,
    );
    if (!permitido || !tokenConFormaValida(token)) return redirigir(RUTA_SIN_ACCESO);

    // Cookies de la petición más las que va escribiendo Auth, para que el cliente lea la
    // sesión nueva en cuanto se crea.
    const vigentes = new Map(request.cookies.getAll().map((c) => [c.name, c.value]));
    const porEscribir = new Map<string, CookieAEscribir>();
    const cliente = clienteConCookies(
      {
        leer: () => [...vigentes].map(([name, value]) => ({ name, value })),
        escribir: (cookies) => {
          for (const cookie of cookies) {
            porEscribir.set(cookie.name, cookie);
            if (cookie.options.maxAge === 0) vigentes.delete(cookie.name);
            else vigentes.set(cookie.name, cookie.value);
          }
        },
      },
      request.headers,
    );

    // ¿El dispositivo ya traía una sesión vigente? Se reemplaza por la nueva.
    const anterior = await sesionAnterior(cliente);
    // Aunque esté bloqueada (0080), la sesión anterior de ESTE dispositivo se reemplaza.
    const { data: claimsAnteriores } = await cliente.auth.getClaims().catch(() => ({ data: null }));
    const idAnterior =
      anterior?.id ??
      (claimsAnteriores?.claims?.is_anonymous ? (claimsAnteriores.claims.sub as string) : null);
    // Si al leerla se refrescó (rota el refresh token), esas cookies se devuelven aunque el
    // canje falle, para no dejar al dispositivo sin su sesión anterior.
    const refrescoAnterior = [...porEscribir.values()];

    const { data: alta, error: errorAlta } = await cliente.auth.signInAnonymously();
    if (esRespuestaDeLimite(errorAlta)) {
      // Límite de inicios anónimos de Supabase (429): se apunta para la jefatura y se le dice a la
      // persona que espere un minuto (el enlace no se gasta).
      await apuntarLimiteDeAnonimos({ enlace: token });
      return conCookies(redirigir(`${RUTA_SIN_ACCESO}?motivo=limite`), refrescoAnterior);
    }
    if (errorAlta || !alta.user) {
      throw new Error(`signInAnonymously falló: ${errorAlta?.message ?? "sin usuario"}`);
    }

    const usuarioId = alta.user.id;
    let sesion: Awaited<ReturnType<typeof canjearEnlace>>;
    try {
      sesion = await canjearEnlace({
        token,
        usuarioId,
        navegador: request.headers.get("user-agent"),
        ip,
        reemplaza: idAnterior,
      });
    } catch (error) {
      // Pudo quedar hecho aunque no llegara la respuesta: lo dice la propia sesión nueva.
      const hecha = await leer(sesionVigente(cliente));
      if (hecha === SIN_LEER) {
        // Nadie se queda con las cookies de la sesión nueva: si quedó abierta, se cierra.
        after(() => descartarCanje(cliente, usuarioId));
        return conCookies(redirigir(RUTA_SIN_SABER), refrescoAnterior);
      }
      if (hecha?.id !== usuarioId) throw error;
      sesion = hecha;
    }
    if (!sesion) {
      // Token inexistente, revocado o de un servicio inactivo: misma respuesta para todos.
      // No se entregan las cookies de la sesión anónima y se borra ese usuario.
      await descartarUsuarioAnonimo(alta.user.id).catch(() => undefined);
      // Transición (0808): un enlace personal de un servicio que ya apagó sus enlaces lleva a
      // «Este enlace ya no sirve», y este equipo queda recordando la dirección de su hospital.
      const apagado = await leer(enlaceApagado(token));
      if (apagado === SIN_LEER) return conCookies(redirigir(RUTA_FALLA), refrescoAnterior);
      if (apagado) {
        const fuera = conCookies(
          redirigir(`${RUTA_ENLACE_APAGADO}?hasta=${encodeURIComponent(apagado.hasta)}`),
          refrescoAnterior,
        );
        const hospital = codigoDeHospital(apagado.hospital);
        if (hospital) {
          await huellaEquipo(true);
          for (const c of cookiesDelHospital(hospital))
            fuera.cookies.set(c.nombre, c.valor, c.opciones);
        }
        return fuera;
      }
      return conCookies(redirigir(RUTA_SIN_ACCESO), refrescoAnterior);
    }

    let personalDeclarado = sesion.personal_declarado_id;
    if (anterior) {
      // Dispositivo compartido del mismo servicio: conserva el nombre elegido para no pedirlo
      // otra vez. Un enlace personal ya trae su persona (0050) y no se toca.
      if (
        !personalDeclarado &&
        anterior.personal_declarado_id &&
        anterior.servicio_id === sesion.servicio_id &&
        ambitoConNombre(sesion.ambito)
      ) {
        const { error } = await cliente
          .schema("app")
          .rpc("declarar_personal", { personal: anterior.personal_declarado_id });
        if (!error) personalDeclarado = anterior.personal_declarado_id;
      }
    }
    // El enlace ya se usó: si no se pudo cerrar la sesión anterior, entra igual (sus cookies ya no quedan aquí).
    if (idAnterior) await cerrarSesionAnterior(idAnterior, usuarioId);

    // Transición (0808): el teléfono de un enlace personal cuya persona aún no tiene PIN de 6 pasa
    // por «Los enlaces se van a apagar…» y «Crea tu PIN» (/bienvenida).
    if (sesion.nombre_fijo && !sesion.compartida && (await pideCrearPin(cliente)))
      return conCookies(redirigir(RUTA_BIENVENIDA), porEscribir.values());

    return conCookies(
      // La computadora del piso entra bloqueada: nombre + PIN para capturar.
      redirigir(
        sesion.compartida ? RUTA_DESBLOQUEAR : destinoTrasCanje(sesion.ambito, personalDeclarado),
      ),
      porEscribir.values(),
    );
  } catch (error) {
    // Nunca se registra el token: solo el motivo.
    console.error("Canje de enlace fallido:", error instanceof Error ? error.message : error);
    return redirigir(RUTA_FALLA);
  }
}

/** Con la sesión recién canjeada: ¿es un teléfono de enlace sin PIN de 6 en plena transición? */
async function pideCrearPin(cliente: ReturnType<typeof clienteConCookies>): Promise<boolean> {
  const [{ data: transicion }, { data: estado }] = await Promise.all([
    cliente.schema("app").rpc("mi_transicion"),
    cliente.schema("app").rpc("fn_estado_sesion", { p_marcar: false }),
  ]);
  const t = transicion?.[0];
  return Boolean(t?.migrable && t.vigente && estado?.[0] && !estado[0].tiene_pin_6);
}

/**
 * 303 con Location relativa: el navegador vuelve al mismo origen por el que llegó (y para el
 * que se emitieron las cookies), sin depender de cómo Next reconstruye request.url.
 */
function redirigir(ruta: string) {
  return new NextResponse(null, {
    status: 303,
    headers: { Location: ruta, ...CABECERAS_SIN_RASTRO },
  });
}

function conCookies(respuesta: NextResponse, cookies: Iterable<CookieAEscribir>) {
  for (const { name, value, options } of cookies) respuesta.cookies.set(name, value, options);
  return respuesta;
}

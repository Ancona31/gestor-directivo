import { esRobotDeVistaPrevia } from "@/lib/dominio/quirofano/mesa/enlace-dia";
import { ipDelCliente } from "@/lib/servidor/origen";
import { RUTA_COLEGIADA } from "./colegiada";
import { RUTA_PROVEEDOR } from "./proveedor";
import { RUTA_ENTRADA, RUTA_ENTRAR_JEFE, rutaDeAcceso } from "./rutas-acceso";

/**
 * Reglas puras del canje del enlace secreto (AUDITORIA §5.2). Sin red ni secretos: las
 * usan el route handler de /e/[token], el proxy y las pruebas.
 */

/** app.crear_enlace_persona y app.crear_enlace_piso devuelven 32 bytes en base64url sin relleno: 43 caracteres. */
const FORMA_TOKEN = /^[A-Za-z0-9_-]{43}$/;

export function tokenConFormaValida(token: string): boolean {
  return FORMA_TOKEN.test(token);
}

/** Intentos de canje por IP: 10 cada 15 minutos. */
export const LIMITE_CANJE = { maximo: 10, ventanaSegundos: 15 * 60 } as const;

/** Marcador de los ámbitos sin pantallas todavía (kiosko, pantalla). */
export const RUTA_DISPOSITIVO = "/dispositivo";

/** Rutas de (personal) y (dispositivo): requieren una sesión de dispositivo vigente. */
export const RUTAS_PERSONAL = [
  "/elige-nombre",
  "/inicio",
  RUTA_DISPOSITIVO,
  // Pantallas del piso (personal y también el jefe con su cuenta).
  "/hoy",
  "/censo",
  "/pendientes",
  // "Más" del teléfono (navegación por bloques): entrega de guardia, Mi acceso y cerrar sesión.
  "/mas",
  // Acceso del dispositivo (0080–0081): proteger, desbloquear, PIN y dispositivos propios.
  "/proteger",
  "/desbloquear",
  "/mi-acceso",
  // Primer ingreso con código: crear el PIN de 6 y la huella (tanda 2b de Acceso).
  "/bienvenida",
  // Apariencia de cada persona (0130): tema del modo claro, intensidad y claro/oscuro.
  "/tema",
  // Configuración en siete partes (el engrane): el jefe y su suplente ven las siete; el resto del
  // personal, solo «Mi cuenta». La colegiada y el proveedor siguen confinados en su pantalla.
  "/configuracion",
  // La colegiada y su moderador (0810): la única pantalla que abre una sesión de la colegiada.
  RUTA_COLEGIADA,
  // El proveedor de material (0819): su pantalla (la llena Quirófano).
  RUTA_PROVEEDOR,
  // Quirófano del servicio (0850): jefe, suplente, médicos de base y residentes. La colegiada y el
  // proveedor siguen confinados en su pantalla (proxy).
  "/quirofano",
  // Administrativo (fase 11): el Calendario, para todo el servicio.
  "/administrativo",
] as const;

export {
  RUTA_BIENVENIDA,
  RUTA_DESBLOQUEAR,
  RUTA_ENTRADA,
  RUTA_ENTRAR_JEFE,
  RUTA_HOSPITAL,
  RUTA_MI_ACCESO,
  RUTA_PROTEGER,
  rutaDeAcceso,
} from "./rutas-acceso";
/** Destino seguro tras desbloquear: solo rutas del personal, nunca otro origen. */
export function destinoTrasDesbloquear(siguiente: string | null | undefined): string {
  if (!siguiente || !siguiente.startsWith("/") || siguiente.startsWith("//")) return "/inicio";
  const ruta = siguiente.split(/[?#]/)[0];
  return esRutaPersonal(ruta) && !rutaDeAcceso(ruta) ? siguiente : "/inicio";
}

/** Página única para "sin sesión", "enlace no válido" y "demasiados intentos". */
export const RUTA_SIN_ACCESO = "/sin-acceso";

export function esRutaPersonal(ruta: string): boolean {
  return RUTAS_PERSONAL.some((base) => ruta === base || ruta.startsWith(`${base}/`));
}

/**
 * Pantallas del jefe de servicio, dentro de (personal). Exigen la cuenta del jefe (login real
 * de Supabase Auth, ligada a personal.auth_user_id; Parte XI §11.2): una sesión de dispositivo
 * no basta, porque el enlace se comparte.
 */
export const RUTA_JEFATURA = "/jefatura";

export function esRutaJefatura(ruta: string): boolean {
  return ruta === RUTA_JEFATURA || ruta.startsWith(`${RUTA_JEFATURA}/`);
}

/** Intentos de entrada del jefe por IP: 8 cada 15 minutos. */
export const LIMITE_ENTRADA_JEFE = { maximo: 8, ventanaSegundos: 15 * 60 } as const;

/**
 * Pantallas del piso que el jefe usa con su cuenta: si su confirmación vence ahí, vuelve ahí tras
 * confirmar (0603).
 */
const PISO_DEL_JEFE = [
  "/hoy",
  "/censo",
  "/pendientes",
  "/tema",
  "/quirofano",
  "/administrativo",
  "/configuracion",
] as const;

/**
 * Destino seguro tras entrar: la jefatura o las pantallas del piso del jefe, nunca otro origen. El
 * moderador sin jefatura (grupo 'moderador' de app.fn_estado_cuenta, 0810) va a /colegiada.
 */
export function destinoTrasEntrar(
  siguiente: string | null | undefined,
  grupo?: string | null,
): string {
  if (grupo === "moderador") return RUTA_COLEGIADA;
  if (
    !siguiente ||
    !siguiente.startsWith("/") ||
    siguiente.startsWith("//") ||
    siguiente.includes("\\")
  )
    return RUTA_JEFATURA;
  const ruta = siguiente.split(/[?#]/)[0];
  const delPiso = [...PISO_DEL_JEFE, RUTA_COLEGIADA].some(
    (base) => ruta === base || ruta.startsWith(`${base}/`),
  );
  return esRutaJefatura(ruta) || delPiso ? siguiente : RUTA_JEFATURA;
}

/**
 * IP del cliente que fija la plataforma (src/lib/servidor/origen.ts): en Vercel,
 * x-vercel-forwarded-for; fuera, null. Nunca x-forwarded-for ni x-real-ip tal cual.
 */
export function ipDeCabeceras(cabeceras: Pick<Headers, "get">): string | null {
  return ipDelCliente(cabeceras);
}

/** Cabeceras propias que la bitácora lee (0015: contexto_origen 'cabeceras_app'). */
export const CABECERA_NAVEGADOR = "x-dispositivo-navegador";
export const CABECERA_IP = "x-dispositivo-ip";

/**
 * Lo que el servidor de Next reenvía a Supabase en cada llamada hecha a nombre de un
 * dispositivo o del jefe: el user-agent real y la IP que fija la plataforma. Se arma SOLO con
 * `user-agent` y la IP de ipDeCabeceras; nunca se reenvían x-dispositivo-* que traiga la
 * petición, para que el navegador no las dicte a través del servidor.
 *
 * Límite: son declarativas. El user-agent lo pone el navegador, y quien tenga la clave pública
 * y una sesión puede llamar a la API de Supabase directo con las cabeceras que quiera. Sirven
 * para reconstruir qué pasó, no como prueba; la IP verificada es la que el servidor guardó al
 * canjear (sesiones_dispositivo.ip).
 */
export function cabecerasDeDispositivo(peticion: Pick<Headers, "get">): Record<string, string> {
  const cabeceras: Record<string, string> = {};
  // Sin caracteres de control ni fuera de ASCII imprimible (fetch rechazaría la cabecera).
  const navegador = peticion
    .get("user-agent")
    ?.replace(/[^\x20-\x7e]/g, "")
    .slice(0, 512)
    .trim();
  if (navegador) cabeceras[CABECERA_NAVEGADOR] = navegador;
  const ip = ipDeCabeceras(peticion);
  if (ip) cabeceras[CABECERA_IP] = ip;
  return cabeceras;
}

/** Ámbitos en que el dispositivo declara quién lo usa. */
export function ambitoConNombre(ambito: string): boolean {
  return ambito === "personal" || ambito === "quirofano";
}

/**
 * A dónde va el dispositivo después de canjear: URL limpia, sin el token. El enlace personal
 * (uno por persona, 0050) ya trae su nombre y va directo a /hoy; solo el dispositivo
 * compartido de quirófano pasa por "elige tu nombre".
 */
export function destinoTrasCanje(ambito: string, personalDeclarado: string | null): string {
  // La colegiada (0810) no tiene Piso: su pantalla.
  if (ambito === "colegiada") return RUTA_COLEGIADA;
  // El proveedor (0819) tampoco: la suya.
  if (ambito === "proveedor") return RUTA_PROVEEDOR;
  // Kiosko y pantalla no tienen páginas todavía: marcador propio, nunca /inicio.
  if (!ambitoConNombre(ambito)) return RUTA_DISPOSITIVO;
  if (!personalDeclarado) return "/elige-nombre";
  // El personal entra directo a "Hoy en el piso": /inicio solo lo reenviaba allá, y esa
  // redirección llegaba dentro de un Suspense (del lado del cliente, tras "load") y chocaba con la
  // navegación siguiente (ERR_ABORTED). Quirófano aún no tiene pantallas: su saludo de /inicio.
  return ambito === "personal" ? "/hoy" : "/inicio";
}

/** La portada: también es el start_url de la app instalada (manifest.ts). */
export const RUTA_PORTADA = "/";

/**
 * A dónde manda la portada (punto 36 del 2-dic). La portada no tiene contenido propio: la app
 * instalada abre aquí y debe caer directo donde trabaja cada quien.
 *  - cuenta del jefe vigente: su tablero (/jefatura);
 *  - cuenta con contraseña a la que le falta su segundo factor: ese paso;
 *  - dispositivo con sesión usable (vigente o bloqueada): lo mismo que tras canjear su enlace
 *    (/hoy el personal; el bloqueo lo resuelve después el proxy mandando a desbloquear);
 *  - sin nada de eso: a entrar (allí mismo se explica que el personal usa su enlace).
 */
export function destinoDePortada(sesion: {
  jefe: boolean;
  pasoCuenta: string | null;
  /** Cuenta del moderador de la colegiada sin jefatura (0810), ya confirmada: a /colegiada. */
  moderador?: boolean;
  dispositivo: {
    estado: string;
    ambito: string;
    personaId: string | null;
    compartida?: boolean;
  } | null;
  /** Este equipo ya abrió la dirección de su hospital: sin sesión, a /entrada. */
  hospitalRecordado?: boolean;
}): string {
  if (sesion.jefe) return RUTA_JEFATURA;
  if (sesion.pasoCuenta)
    return `${sesion.pasoCuenta}?siguiente=${encodeURIComponent(sesion.moderador ? RUTA_COLEGIADA : RUTA_JEFATURA)}`;
  if (sesion.moderador) return RUTA_COLEGIADA;
  const d = sesion.dispositivo;
  // La computadora del piso no elige nombre: quién es lo dice su PIN.
  if (d?.compartida && d.ambito === "personal" && d.estado !== "cerrada") return "/hoy";
  if (d && d.estado !== "cerrada") return destinoTrasCanje(d.ambito, d.personaId);
  return sesion.hospitalRecordado ? RUTA_ENTRADA : RUTA_ENTRAR_JEFE;
}

/**
 * Cabeceras de toda respuesta de /e/[token]: que el token no viaje en el Referer, que nada
 * la guarde en caché y que no se indexe.
 */
export const CABECERAS_SIN_RASTRO: Readonly<Record<string, string>> = {
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "private, no-cache, no-store, must-revalidate, max-age=0",
  Pragma: "no-cache",
  Expires: "0",
  "X-Robots-Tag": "noindex, nofollow",
};

/** Lo que recibe quien no es una persona abriendo el enlace: solo el título, sin decir si el enlace existe. */
const PAGINA_SOLO_TITULO = `<!doctype html><html lang="es-MX"><head><meta charset="utf-8"><title>Argus</title></head><body><h1>Argus</h1></body></html>`;

/**
 * Un enlace de un solo uso se canjea solo cuando una persona lo abre. A un robot, a una petición HEAD y a
 * una carga anticipada del navegador se les contesta aquí, sin tocar nada; a una persona, null.
 */
export function respuestaSinCanje(peticion: Pick<Request, "method" | "headers">): Response | null {
  // 503: el navegador descarta lo anticipado y pide de verdad la página cuando la persona la abre.
  if (/prefetch|prerender/i.test(peticion.headers.get("sec-purpose") ?? ""))
    return new Response(null, { status: 503, headers: CABECERAS_SIN_RASTRO });
  const cabeza = peticion.method === "HEAD";
  if (!cabeza && !esRobotDeVistaPrevia(peticion.headers.get("user-agent"))) return null;
  return new Response(cabeza ? null : PAGINA_SOLO_TITULO, {
    headers: { ...CABECERAS_SIN_RASTRO, "Content-Type": "text/html; charset=utf-8" },
  });
}

/** Solo se abre como página, nunca dentro de otra (la programación pública). */
export const CABECERAS_SIN_MARCO: Readonly<Record<string, string>> = {
  "Content-Security-Policy": "frame-ancestors 'none'",
  "X-Frame-Options": "DENY",
};

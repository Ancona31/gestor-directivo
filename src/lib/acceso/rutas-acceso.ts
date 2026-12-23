// Rutas de las pantallas de acceso (0080). Sin dependencias de Node: lo importan también
// componentes de cliente (canje.ts usa node:net y no puede ir al navegador).

import { RUTA_REGISTRO } from "./registro";

/** Pantalla de desbloqueo (dispositivo bloqueado por inactividad o computadora del piso). */
export const RUTA_DESBLOQUEAR = "/desbloquear";

/** Mi PIN, mis dispositivos y "Bloquear ahora" (dispositivo personal desbloqueado). */
export const RUTA_MI_ACCESO = "/mi-acceso";

/** Tema de cada persona: color del modo claro, intensidad y claro/oscuro/automático (0130). */
export const RUTA_TEMA = "/tema";

/** Registro de la huella, cara o PIN de un dispositivo personal recién dado de alta. */
export const RUTA_PROTEGER = "/proteger";

/** Primer ingreso con código (o sin PIN de 6 todavía): crear el PIN y la huella (0805, 0811). */
export const RUTA_BIENVENIDA = "/bienvenida";

/** Entrada del jefe con correo y contraseña (pública). */
export const RUTA_ENTRAR_JEFE = "/entrar";

/** Entrada del hospital en un equipo nuevo: nombre + PIN, huella o código (pública). */
export const RUTA_ENTRADA = "/entrada";

/** Dirección fija de cada hospital: /h/<código> (pública; deja el hospital en el equipo). */
export const RUTA_HOSPITAL = "/h";

/** Enlace de invitación del servicio: /r/<código> (pública; lleva a /registro, 1003). */
export const RUTA_INVITACION = "/r";

/** «Este enlace ya no sirve» (pública): el enlace personal de antes, tras la transición (0808). */
export const RUTA_ENLACE_APAGADO = "/enlace-apagado";

/** Cookie httpOnly con el código del hospital que este equipo recuerda (nunca un id de unidad). */
export const COOKIE_HOSPITAL = "gd_hospital";

/** Pantallas que un dispositivo bloqueado o sin proteger todavía puede abrir. */
export function rutaDeAcceso(ruta: string): boolean {
  return [RUTA_DESBLOQUEAR, RUTA_PROTEGER, RUTA_BIENVENIDA].some(
    (base) => ruta === base || ruta.startsWith(`${base}/`),
  );
}

/** PIN de la cuenta del jefe (0597): crearlo, cambiarlo, desbloquearlo y ver los intentos. */
export const RUTA_MI_PIN = "/jefatura/mi-pin";

/** Cookie (no secreta) con lo que se usó la última vez en este equipo para confirmar la cuenta. */
export const COOKIE_CONFIRMAR_CON = "gd_confirmar_con";

/** Jefatura › Accesos: lista, códigos de la hoja y de 10 minutos. */
export const RUTA_JEFATURA_ACCESOS = "/jefatura/accesos";

/**
 * Pantallas de acceso que no deben quedar en ninguna caché compartida ni dejar su dirección en el
 * Referer de lo que carguen (cierre de Acceso, parte N): la entrada del hospital, el registro
 * con enlace, la del jefe, el primer ingreso, desbloquear, Mi acceso, la colegiada, el proveedor, Jefatura › Accesos y sus
 * vecinas. El proxy
 * les pone CABECERAS_SIN_RASTRO (src/lib/acceso/canje.ts).
 */
const RUTAS_SIN_RASTRO = [
  RUTA_HOSPITAL,
  RUTA_ENTRADA,
  RUTA_INVITACION,
  RUTA_REGISTRO,
  RUTA_ENTRAR_JEFE,
  RUTA_BIENVENIDA,
  RUTA_DESBLOQUEAR,
  RUTA_PROTEGER,
  RUTA_MI_ACCESO,
  RUTA_ENLACE_APAGADO,
  RUTA_JEFATURA_ACCESOS,
  // Configuración › Personas y acceso (entrega 2A): la bandeja, el enlace y QR del servicio, los
  // teléfonos y los códigos que antes solo se veían en Jefatura › Accesos.
  "/configuracion/personas",
  RUTA_MI_PIN,
  "/colegiada",
  "/proveedor",
  "/sin-acceso",
] as const;

export function esRutaSinRastro(ruta: string): boolean {
  return RUTAS_SIN_RASTRO.some((base) => ruta === base || ruta.startsWith(`${base}/`));
}

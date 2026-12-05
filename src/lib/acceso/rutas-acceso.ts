// Rutas de las pantallas de acceso (0080). Sin dependencias de Node: lo importan también
// componentes de cliente (canje.ts usa node:net y no puede ir al navegador).

/** Pantalla de desbloqueo (dispositivo bloqueado por inactividad o computadora del piso). */
export const RUTA_DESBLOQUEAR = "/desbloquear";

/** Mi PIN, mis dispositivos y "Bloquear ahora" (dispositivo personal desbloqueado). */
export const RUTA_MI_ACCESO = "/mi-acceso";

/** Tema de cada persona: color del modo claro, intensidad y claro/oscuro/automático (0130). */
export const RUTA_TEMA = "/tema";

/** Registro de la huella, cara o PIN de un dispositivo personal recién dado de alta. */
export const RUTA_PROTEGER = "/proteger";

/** Pantallas que un dispositivo bloqueado o sin proteger todavía puede abrir. */
export function rutaDeAcceso(ruta: string): boolean {
  return [RUTA_DESBLOQUEAR, RUTA_PROTEGER].some(
    (base) => ruta === base || ruta.startsWith(`${base}/`),
  );
}

/** PIN de la cuenta del jefe (0597): crearlo, cambiarlo, desbloquearlo y ver los intentos. */
export const RUTA_MI_PIN = "/jefatura/mi-pin";

/** Cookie (no secreta) con lo que se usó la última vez en este equipo para confirmar la cuenta. */
export const COOKIE_CONFIRMAR_CON = "gd_confirmar_con";

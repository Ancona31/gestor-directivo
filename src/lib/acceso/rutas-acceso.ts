// Rutas de las pantallas de acceso (0080). Sin dependencias de Node: lo importan también
// componentes de cliente (canje.ts usa node:net y no puede ir al navegador).

/** Pantalla de desbloqueo (dispositivo bloqueado por inactividad o computadora del piso). */
export const RUTA_DESBLOQUEAR = "/desbloquear";

/** Mi PIN, mis dispositivos y "Bloquear ahora" (dispositivo personal desbloqueado). */
export const RUTA_MI_ACCESO = "/mi-acceso";

/** Registro de la huella, cara o PIN de un dispositivo personal recién dado de alta. */
export const RUTA_PROTEGER = "/proteger";

/** Pantallas que un dispositivo bloqueado o sin proteger todavía puede abrir. */
export function rutaDeAcceso(ruta: string): boolean {
  return [RUTA_DESBLOQUEAR, RUTA_PROTEGER].some(
    (base) => ruta === base || ruta.startsWith(`${base}/`),
  );
}

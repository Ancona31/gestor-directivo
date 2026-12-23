/**
 * Mensajes de la configuración del acceso que vive fuera de la app (auditoría de arranque, G2 y
 * «salud»; docs/especificacion/acceso.md §11). Nunca «Vuelve a intentarlo»: reintentar no arregla
 * una clave que falta. A la persona, qué hacer; a la jefatura, qué falta exactamente y dónde.
 */

/** A quien intenta entrar, crear o cambiar su PIN, o usar un código. */
export const PIN_NO_DISPONIBLE =
  "La entrada con PIN no está disponible por un problema del servidor. Avisa a tu jefatura.";

/** Supabase rechazó la sesión nueva por su límite de inicios anónimos por hora (429). */
export const DEMASIADAS_ENTRADAS =
  "Hay demasiadas entradas en este momento. Espera un minuto e inténtalo de nuevo.";

/** Lo que falta, para la jefatura (aviso rojo de Jefatura › Accesos y sus acciones). */
export type FaltaDeAcceso =
  | "pimienta_falta"
  | "pimienta_mal_formada"
  | "pimienta_anterior_mal_formada"
  | "pimienta_misma_version"
  | "pimienta_desconocida"
  | "anonimos_apagados"
  | "limite_anonimos"
  | "sin_direccion"
  | "tarea_sin_programar";

export const TEXTO_FALTA: Record<FaltaDeAcceso, string> = {
  pimienta_falta:
    "Falta la clave de los PIN en el servidor (ACCESO_PIMIENTA). Nadie puede crear ni usar su PIN hasta que se ponga en Vercel.",
  pimienta_mal_formada:
    "La clave de los PIN del servidor (ACCESO_PIMIENTA) está mal escrita: deben ser 32 bytes en base64. Nadie puede crear ni usar su PIN hasta que se corrija en Vercel.",
  pimienta_anterior_mal_formada:
    "La clave anterior de los PIN (ACCESO_PIMIENTA_ANTERIOR) está mal escrita. Corrígela o quítala en Vercel; mientras, nadie puede crear ni usar su PIN.",
  pimienta_misma_version:
    "ACCESO_PIMIENTA y ACCESO_PIMIENTA_ANTERIOR chocan. Genera otra ACCESO_PIMIENTA en Vercel; mientras, nadie puede crear ni usar su PIN.",
  pimienta_desconocida:
    "Hubo intentos de PIN o código que el servidor no pudo comprobar: se guardaron con otra clave (ACCESO_PIMIENTA). Revisa la clave en Vercel; si se perdió, manda a cada quien un código para crear su PIN nuevo.",
  anonimos_apagados:
    "Supabase no deja crear sesiones nuevas: enciende los inicios anónimos (Authentication › Sign In / Providers › Allow anonymous sign-ins). Nadie puede entrar en un equipo nuevo hasta entonces.",
  limite_anonimos:
    "Supabase rechazó entradas en las últimas 24 horas por su límite de inicios anónimos por hora. Súbelo en Supabase › Authentication › Rate Limits (recomendado 1000 por hora).",
  sin_direccion: "Tu hospital no tiene dirección para entrar. Avisa a quien administra la app.",
  tarea_sin_programar:
    "La tarea diaria del acceso no está programada en Supabase (pg_cron: mantener_accesos). Los equipos inactivos no se cierran solos.",
};

/** Para una acción de la jefatura que no pudo crear un código por la clave del servidor. */
export const CODIGO_SIN_CLAVE =
  "No se pudo crear el código: la clave de los PIN del servidor (ACCESO_PIMIENTA) falta o está mal escrita. Revísala en Vercel.";

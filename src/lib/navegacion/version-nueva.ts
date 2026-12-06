/**
 * Cliente con una versión anterior a la del servidor (la PWA quedó abierta durante un
 * despliegue): sus acciones de servidor ya no existen ("Server Action … was not found") o sus
 * fragmentos de JavaScript ya no están (ChunkLoadError). Nada de eso se arregla reintentando:
 * se recarga para traer la versión nueva, en un momento seguro (momento-seguro.ts). Además de
 * reaccionar a esos errores, la app pregunta su versión al servidor (/api/version) al volver a
 * primer plano, al cambiar de pantalla y cada INTERVALO_SONDEO_MS, y se recarga sola si cambió
 * (decisión del jefe, 6 dic: «sola, en momento seguro»). Sin datos de pacientes.
 */

/**
 * Versión de ESTA compilación (next.config.ts la incrusta: id del despliegue de Vercel, o el
 * commit, o "local"). La misma expresión en el cliente y en /api/version.
 */
export const VERSION_APP: string = process.env.VERSION_APP ?? "local";

/** Ruta que responde la versión del servidor (sin caché). */
export const RUTA_VERSION = "/api/version";

/** Cada cuánto se pregunta la versión con la app a la vista (además de al volver y al navegar). */
export const INTERVALO_SONDEO_MS = 5 * 60_000;

/** Entre dos preguntas seguidas (foco, visibilidad y pageshow llegan juntos), al menos esto. */
export const SONDEO_MINIMO_MS = 15_000;

/** Clave de sessionStorage: a qué versión del servidor se recargó y cuándo (evita bucles). */
export const CLAVE_RECARGA_HACIA = "gestor:recarga-hacia";

/** Tras recargar hacia una versión, no se vuelve a recargar hacia LA MISMA en este lapso. */
export const VENTANA_MISMA_VERSION_MS = 30 * 60_000;

/** ¿La versión que dice el servidor es otra que la de este cliente? Sin dato, no. */
export function hayVersionNueva(cliente: string, servidor: unknown): boolean {
  if (typeof servidor !== "string") return false;
  const s = servidor.trim();
  return s.length > 0 && cliente.trim().length > 0 && s !== cliente.trim();
}

export interface RecargaHacia {
  hacia: string;
  en: number;
}

/** Lee lo guardado en CLAVE_RECARGA_HACIA; cualquier cosa rara cuenta como nada. */
export function leerRecargaHacia(texto: string | null): RecargaHacia | null {
  if (!texto) return null;
  try {
    const v = JSON.parse(texto) as Partial<RecargaHacia>;
    return typeof v.hacia === "string" && typeof v.en === "number" && Number.isFinite(v.en)
      ? { hacia: v.hacia, en: v.en }
      : null;
  } catch {
    return null;
  }
}

/**
 * ¿Recargar para traer la versión `servidor`? No si ya se recargó hacia esa misma versión hace
 * poco y el cliente sigue siendo otro (la recarga no la trajo: caché intermedia, despliegue a
 * medias). Así nunca hay recargas en cadena; la siguiente versión distinta sí se intenta.
 */
export function puedeRecargarHacia(
  servidor: string,
  anterior: RecargaHacia | null,
  ahora: number,
): boolean {
  if (!anterior || anterior.hacia !== servidor) return true;
  return !(ahora - anterior.en < VENTANA_MISMA_VERSION_MS);
}

/** Evento de ventana con el que cualquier parte de la app pide el aviso y la recarga. */
export const EVENTO_VERSION_NUEVA = "gestor:version-nueva";

/** Clave de sessionStorage con la hora de la última recarga automática (evita ciclos). */
export const CLAVE_ULTIMA_RECARGA = "gestor:recarga-version";

/** Tras una recarga automática, otra dentro de esta ventana ya no es automática (pide el clic). */
export const VENTANA_SIN_CICLO_MS = 30_000;

const MENSAJES = [
  /Server Action "[^"]*" was not found on the server/i,
  /failed-to-find-server-action/i,
  /Failed to load chunk/i,
  /Loading (CSS )?chunk [\w/.-]+ failed/i,
  /Failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
  /Importing a module script failed/i,
];

/** ¿El error dice que este cliente es de una versión que el servidor ya no tiene? */
export function esClienteDesactualizado(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { name?: unknown; message?: unknown; cause?: unknown };
  if (e.name === "UnrecognizedActionError" || e.name === "ChunkLoadError") return true;
  if (typeof e.message === "string" && MENSAJES.some((re) => re.test(e.message as string)))
    return true;
  return e.cause !== error && esClienteDesactualizado(e.cause);
}

/** ¿Se puede recargar sola, o ya se recargó hace poco por lo mismo (y hay que pedir el clic)? */
export function puedeRecargarSola(ultimaRecarga: number | null, ahora: number): boolean {
  return ultimaRecarga === null || !(ahora - ultimaRecarga < VENTANA_SIN_CICLO_MS);
}

/** Pide el aviso de versión nueva (lo atiende AvisoVersionNueva, montado en la raíz). */
export function avisarVersionNueva() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENTO_VERSION_NUEVA));
}

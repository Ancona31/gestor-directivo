/**
 * Cliente con una versión anterior a la del servidor (la PWA quedó abierta durante un
 * despliegue): sus acciones de servidor ya no existen ("Server Action … was not found") o sus
 * fragmentos de JavaScript ya no están (ChunkLoadError). Nada de eso se arregla reintentando:
 * se avisa y se recarga para traer la versión nueva. Sin datos de pacientes.
 */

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

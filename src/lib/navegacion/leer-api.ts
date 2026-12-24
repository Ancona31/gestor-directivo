import { avisarVersionNueva } from "./version-nueva";

/** Una lectura por GET que no se pudo hacer, con el texto para la persona. */
export class FallaDeLectura extends Error {
  constructor(
    mensaje: string,
    /** La sesión terminó o se bloqueó: lo que haya en memoria ya no le toca a quien mira. */
    readonly sesionVencida = false,
  ) {
    super(mensaje);
    this.name = "FallaDeLectura";
  }
}

/** Lo que se dice cuando una lectura no llega (sin red o el servidor no responde). */
export const SIN_RESPUESTA = "No hubo respuesta del servidor. Revisa la conexión.";

/**
 * GET a una ruta de la app, nunca de caché y cancelable. Si no contesta bien, `FallaDeLectura`; una
 * ruta que ya no existe es de una versión anterior y pide el aviso «Hay una versión nueva». Cancelar
 * rechaza con el `AbortError` de siempre.
 */
export async function leerApi(ruta: string, señal?: AbortSignal): Promise<Response> {
  let r: Response;
  try {
    r = await fetch(ruta, { cache: "no-store", signal: señal });
  } catch (e) {
    if (señal?.aborted) throw e;
    throw new FallaDeLectura(SIN_RESPUESTA);
  }
  if (r.ok) return r;
  if (r.status === 404) avisarVersionNueva();
  const cuerpo = (await r.json().catch(() => null)) as {
    error?: string;
    sesionVencida?: boolean;
  } | null;
  throw new FallaDeLectura(cuerpo?.error ?? SIN_RESPUESTA, cuerpo?.sesionVencida === true);
}

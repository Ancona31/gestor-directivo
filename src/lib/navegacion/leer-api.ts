import { anunciarSesionCerrada, anunciarSesionVencida } from "./sesion-cerrada";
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

/** De quién es la respuesta (la sesión y la persona que declaró). */
export const CABECERA_QUIEN = "x-quien";
const OTRA_PERSONA = "Ahora otra persona usa este equipo. Vuelve a intentarlo.";
let quien: string | null = null;

/**
 * GET a una ruta de la app (POST si contesta un secreto o anota algo), nunca de caché y cancelable. Si
 * no contesta bien, `FallaDeLectura`; una ruta que ya no existe es de una versión anterior y pide el
 * aviso «Hay una versión nueva». Cancelar rechaza con el `AbortError` de siempre.
 *
 * Con la sesión bloqueada o terminada, o si la contestaron a nombre de otra persona, además se avisa a
 * quien guarda algo en memoria (sesion-cerrada.ts); bloqueada o terminada, la app sale a desbloquear o a
 * la entrada (VigiladorSesion). «No se pudo comprobar» (503) no es nada de eso: solo falla.
 */
export async function leerApi(
  ruta: string,
  señal?: AbortSignal,
  metodo: "GET" | "POST" = "GET",
): Promise<Response> {
  let r: Response;
  try {
    r = await fetch(ruta, { method: metodo, cache: "no-store", signal: señal });
  } catch (e) {
    if (señal?.aborted) throw e;
    throw new FallaDeLectura(SIN_RESPUESTA);
  }
  if (r.ok) {
    const de = r.headers.get(CABECERA_QUIEN);
    const cambio = de !== null && quien !== null && de !== quien;
    quien = de ?? quien;
    if (!cambio) return r;
    void r.body?.cancel();
    anunciarSesionCerrada();
    throw new FallaDeLectura(OTRA_PERSONA, true);
  }
  if (r.status === 404) avisarVersionNueva();
  const cuerpo = (await r.json().catch(() => null)) as {
    error?: string;
    sesionVencida?: boolean;
  } | null;
  const vencida = cuerpo?.sesionVencida === true;
  if (vencida) anunciarSesionVencida();
  throw new FallaDeLectura(cuerpo?.error ?? SIN_RESPUESTA, vencida);
}

import { personaDelDocumento } from "./pestana";

/**
 * Cada guardado dice de quién es la pantalla de donde salió, y la base lo rechaza si en el equipo ya
 * está otra persona (`app.revisar_persona`, 1532). El dato solo sirve para rechazar: a nombre de quién
 * queda lo decide siempre la base con la sesión.
 *
 * Es la persona del documento (`pestana.ts`), no la de la cookie: un documento es de una sola persona
 * mientras dura, así que lo que espera en la fila sale con quien lo tocó aunque haya entrado otra.
 */
export const CABECERA_PERSONA = "x-persona-de-la-pestana";

/** Una acción sin este dato (una pantalla de antes de publicarse esto, o que no supo de quién era). */
export const SIN_DECIR = "sin-decir";

/** Envuelve `fetch`: lo que se manda a esta misma app, salvo las lecturas (GET), lleva la persona. */
export function decirDeQuienEs(): void {
  const original = window.fetch;
  window.fetch = (entrada, init) => {
    const metodo = (
      init?.method ?? (entrada instanceof Request ? entrada.method : "GET")
    ).toUpperCase();
    const persona = metodo === "GET" || metodo === "HEAD" ? null : personaDelDocumento();
    if (persona === null) return original(entrada, init);
    const url = new URL(entrada instanceof Request ? entrada.url : entrada, window.location.href);
    if (url.origin !== window.location.origin) return original(entrada, init);
    const cabeceras = new Headers(
      init?.headers ?? (entrada instanceof Request ? entrada.headers : undefined),
    );
    cabeceras.set(CABECERA_PERSONA, persona);
    return original(entrada, { ...init, headers: cabeceras });
  };
}

/**
 * En el servidor: lo que se le pasa a la base, si la petición guarda. Una pantalla que se pinta (también
 * la que sigue a una acción que redirige) no lo lleva: dice lo de quien está.
 */
export function personaDeLaPeticion(peticion: Pick<Headers, "get" | "has">): string | null {
  const esAccion = peticion.has("next-action");
  if (!esAccion && peticion.has("rsc")) return null;
  const dicha = peticion.get(CABECERA_PERSONA);
  if (dicha && /^[A-Za-z0-9_-]{1,64}$/.test(dicha)) return dicha;
  return esAccion ? SIN_DECIR : null;
}

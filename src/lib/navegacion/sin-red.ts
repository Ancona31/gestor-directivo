import { anotarCancelacion, anotarLeidaTrasEsperar } from "./direccion-de-la-pantalla";
import { RUTA_VERSION } from "./version-nueva";

/**
 * Sin red no se sale de la pantalla. Cuando falla una lectura de página, Next hace una carga completa
 * y, sin conexión, eso abre public/sin-conexion.html y tira la hoja abierta con lo escrito. Aquí:
 *  - si se releía la pantalla que se ve (el en vivo), espera a que vuelva la red y la termina;
 *  - si iba a otra pantalla, ese toque se cancela: se sigue donde se estaba y se dice.
 *
 * Solo toca lecturas de página (GET con el encabezado RSC). Los guardados fallan como siempre: que
 * se repitan solos al volver la red es justo lo que acciones.ts no hace (`experimental.useOffline`
 * de Next sí los repite; por eso no se usa).
 */
const REVISAR_MS = 3_000;
const TOPE_MS = 5_000;

let esperando: Promise<void> | null = null;
const oyentes = new Set<() => void>();
const avisar = () => oyentes.forEach((f) => f());

/** ¿Algo espera a que vuelva la red? (useSyncExternalStore) */
export const sinRed = () => esperando !== null;
export const alCambiarLaRed = (f: () => void) => {
  oyentes.add(f);
  return () => void oyentes.delete(f);
};

async function hastaQueResponda() {
  for (;;) {
    const signal = AbortSignal.timeout(TOPE_MS);
    const pregunta = fetch(RUTA_VERSION, { cache: "no-store", credentials: "omit", signal });
    if (await pregunta.catch(() => null)) break;
    await new Promise((seguir) => {
      setTimeout(seguir, REVISAR_MS);
      window.addEventListener("online", seguir, { once: true });
    });
  }
  esperando = null;
  avisar();
}

/** Termina cuando el servidor vuelve a contestar. */
export function esperarRed(): Promise<void> {
  if (!esperando) {
    esperando = hastaQueResponda();
    avisar();
  }
  return esperando;
}

/** La dirección que pide una lectura de página de Next, o null si es otra cosa. */
function paginaPedida(entrada: RequestInfo | URL, init?: RequestInit): URL | null {
  if (entrada instanceof Request || (init?.method ?? "GET") !== "GET") return null;
  const h = new Headers(init?.headers);
  if (!h.has("rsc") || h.has("next-router-prefetch")) return null;
  const url = new URL(entrada, window.location.href);
  url.searchParams.delete("_rsc");
  return url;
}

const nunca = () => new Promise<never>(() => {});

/**
 * La misma respuesta, sin retrasarla. Si se corta a la mitad, Next no se entera (también sacaría):
 * se queda como si siguiera llegando y `alCortarse` pide otra. Si fue Next quien la canceló, no es un
 * corte: se lo dice tal cual.
 */
function sinCortes(
  r: Response,
  signal: AbortSignal | null | undefined,
  alCortarse: () => void,
): Response {
  const lector = r.body?.getReader();
  if (!lector) return r;
  const cuerpo = new ReadableStream<Uint8Array>({
    async pull(c) {
      const parte = await lector.read().catch((error: unknown) => {
        if (signal?.aborted) throw error;
        return null;
      });
      if (!parte) {
        alCortarse();
        return nunca();
      }
      if (parte.done) c.close();
      else c.enqueue(parte.value);
    },
    cancel: (motivo) => lector.cancel(motivo),
  });
  const { status, statusText, headers, url, redirected } = r;
  return Object.defineProperties(new Response(cuerpo, { status, statusText, headers }), {
    url: { value: url },
    redirected: { value: redirected },
  });
}

/** Ruta y consulta, escritas como las da `useSearchParams`. */
const comoNext = (u: URL) => `${u.pathname}?${u.searchParams}`;

/** La de la barra, si al cancelar un toque hay que volver a ponerla cuando Next ponga la suya. */
let barraPorPoner: string | null = null;
export function reponerBarra(deNext: string) {
  const barra = barraPorPoner;
  barraPorPoner = null;
  // El pase vuelve a poner la suya, y para entonces puede ir en otro paciente: no se le quita.
  if (barra && comoNext(new URL(window.location.href)) === deNext)
    window.history.replaceState(window.history.state, "", barra);
}

/**
 * Descarta en Next la navegación que iba en camino. Restaurar una dirección es lo único que la
 * descarta, y tiene que ser la que Next ya tiene: el pase enseña otra en la barra, y si Next la toma
 * con la pantalla armada para la suya, en la siguiente lectura no la reconoce y puede recargar todo.
 */
function cancelarToque(deNext: string) {
  const barra = window.location.href;
  const igual = comoNext(new URL(barra)) === deNext;
  window.history.replaceState(null, "", igual ? barra : deNext);
  if (!igual) {
    window.history.replaceState(window.history.state, "", barra);
    barraPorPoner = barra;
  }
  anotarCancelacion();
}

/**
 * Envuelve `fetch` para las lecturas de página. `releer` vuelve a pedir la pantalla que se ve y
 * `laDeNext` da la dirección que Next tiene por suya (`usePathname` y `useSearchParams`).
 * Devuelve cómo quitarlo.
 */
export function cuidarLecturas(releer: () => void, laDeNext: () => string): () => void {
  const original = window.fetch;
  const cuidado: typeof fetch = async (entrada, init) => {
    const pagina = paginaPedida(entrada, init);
    if (!pagina) return original(entrada, init);
    const pedida = comoNext(pagina);
    const esEsta = () => pedida === comoNext(new URL(window.location.href));
    const deNext = laDeNext();
    const releyendo = esEsta() || pedida === deNext;
    const antes = { estado: window.history.state, direccion: window.location.href };
    for (let espero = false; ; espero = true)
      try {
        const r = await original(entrada, init);
        if (espero) anotarLeidaTrasEsperar();
        return releyendo ? sinCortes(r, init?.signal, () => void esperarRed().then(releer)) : r;
      } catch (error) {
        if (init?.signal?.aborted) throw error;
        const red = esperarRed();
        if (!releyendo) {
          // Si el corte tardó, la otra pantalla ya se puso (con «Cargando…»): se regresa a esta.
          if (esEsta()) window.history.replaceState(antes.estado, "", antes.direccion);
          cancelarToque(deNext);
          return nunca();
        }
        await red;
        if (pagina.pathname !== window.location.pathname) return nunca();
      }
  };
  window.fetch = cuidado;
  return () => {
    if (window.fetch === cuidado) window.fetch = original;
  };
}

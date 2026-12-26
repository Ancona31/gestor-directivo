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
 * se queda como si siguiera llegando y `alCortarse` pide otra.
 */
function sinCortes(r: Response, alCortarse: () => void): Response {
  const lector = r.body?.getReader();
  if (!lector) return r;
  const cuerpo = new ReadableStream<Uint8Array>({
    async pull(c) {
      const parte = await lector.read().catch(() => null);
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

/**
 * Envuelve `fetch` para las lecturas de página. `releer` vuelve a pedir la pantalla que se ve.
 * Devuelve cómo quitarlo.
 */
export function cuidarLecturas(releer: () => void): () => void {
  const original = window.fetch;
  const cuidado: typeof fetch = async (entrada, init) => {
    const pagina = paginaPedida(entrada, init);
    if (!pagina) return original(entrada, init);
    const { pathname, search } = pagina;
    const esEsta = () => pathname + search === window.location.pathname + window.location.search;
    const releyendo = esEsta();
    const antes = { estado: window.history.state, direccion: window.location.href };
    for (;;)
      try {
        const r = await original(entrada, init);
        return releyendo ? sinCortes(r, () => void esperarRed().then(releer)) : r;
      } catch (error) {
        if (init?.signal?.aborted) throw error;
        const red = esperarRed();
        if (!releyendo) {
          // Si el corte tardó, la otra pantalla ya se puso (con «Cargando…»): se regresa a esta.
          if (esEsta()) window.history.replaceState(antes.estado, "", antes.direccion);
          // Volver a poner la dirección de aquí descarta en Next la navegación que iba en camino.
          window.history.replaceState(null, "", window.location.href);
          return nunca();
        }
        await red;
        if (pathname !== window.location.pathname) return nunca();
      }
  };
  window.fetch = cuidado;
  return () => {
    if (window.fetch === cuidado) window.fetch = original;
  };
}

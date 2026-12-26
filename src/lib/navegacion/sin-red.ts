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

/** Lo que pide una lectura de página de Next, o null si es otra cosa. */
function paginaPedida(entrada: RequestInfo | URL, init?: RequestInit) {
  if (entrada instanceof Request || (init?.method ?? "GET") !== "GET") return null;
  const h = new Headers(init?.headers);
  if (!h.has("rsc") || h.has("next-router-prefetch")) return null;
  const url = new URL(entrada, window.location.href);
  url.searchParams.delete("_rsc");
  return { url, entera: pideTodo(h.get("next-router-state-tree")) };
}

/** ¿Vuelve a pedir la pantalla entera, desde la raíz? Next marca con «refetch» de dónde hacia abajo. */
function pideTodo(arbol: string | null): boolean {
  try {
    return JSON.parse(decodeURIComponent(arbol ?? ""))[3] === "refetch";
  } catch {
    return false;
  }
}

const nunca = () => new Promise<Response>(() => {});

/** Envuelve `fetch` para las lecturas de página. Devuelve cómo quitarlo. */
export function cuidarLecturas(): () => void {
  const original = window.fetch;
  let ultima = 0;
  const cuidado: typeof fetch = async (entrada, init) => {
    const pagina = paginaPedida(entrada, init);
    if (!pagina) return original(entrada, init);
    const { pathname, search } = pagina.url;
    const esEsta = () => pathname + search === window.location.pathname + window.location.search;
    const releyendo = esEsta();
    const antes = { estado: window.history.state, direccion: window.location.href };
    if (releyendo && pagina.entera) ultima++;
    const turno = ultima;
    for (;;)
      try {
        const r = await original(entrada, init);
        if (!releyendo) return r;
        // Un corte a media respuesta también sacaría: se entrega cuando ya llegó completa.
        await r.clone().arrayBuffer();
        // Ya se pidió otra vez la pantalla entera: vale esa. Con las dos, si la dirección cambió sin
        // navegar (el pase, al pasar de paciente), Next hace una carga completa.
        return turno === ultima ? r : nunca();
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
        if (turno !== ultima || pathname !== window.location.pathname) return nunca();
      }
  };
  window.fetch = cuidado;
  return () => {
    if (window.fetch === cuidado) window.fetch = original;
  };
}

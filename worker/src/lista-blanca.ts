// Lista blanca dura de destinos salientes (AUDITORIA H-30): el worker solo habla con la
// base propia, con Telegram y con Resend. Ningún sistema del IMSS, ningún otro host.
// No se puede ampliar por configuración: los dos hosts HTTP están fijos en el código y el
// único variable es el host de la base, que sale de DATABASE_URL.

export const HOSTS_HTTP_PERMITIDOS = ["api.telegram.org", "api.resend.com"] as const;

export class DestinoNoPermitido extends Error {
  constructor(public readonly host: string) {
    super(`Destino saliente no permitido: ${host}`);
    this.name = "DestinoNoPermitido";
  }
}

export interface ListaBlanca {
  /** Lanza DestinoNoPermitido si la URL no es https hacia un host permitido. */
  verificarUrl(url: string | URL): URL;
  /** Lanza DestinoNoPermitido si el host de la base no es el configurado. */
  verificarHostBaseDatos(host: string): void;
  readonly hosts: readonly string[];
}

export function crearListaBlanca(hostBaseDatos: string): ListaBlanca {
  const hostBd = hostBaseDatos.toLowerCase();
  const http = new Set<string>(HOSTS_HTTP_PERMITIDOS);
  return {
    hosts: [...HOSTS_HTTP_PERMITIDOS, hostBd],
    verificarUrl(url) {
      let u: URL;
      try {
        u = new URL(url);
      } catch {
        throw new DestinoNoPermitido("url_invalida");
      }
      // Comparación exacta del hostname ya normalizado por URL: descarta trucos como
      // "api.telegram.org.otro.com", "usuario@otro.com", puertos raros o http plano.
      if (u.protocol !== "https:" || !http.has(u.hostname) || u.port !== "" || u.username || u.password) {
        throw new DestinoNoPermitido(u.hostname || "desconocido");
      }
      return u;
    },
    verificarHostBaseDatos(host) {
      if (host.toLowerCase() !== hostBd) throw new DestinoNoPermitido(host);
    },
  };
}

export type Fetch = typeof globalThis.fetch;

function urlDe(entrada: Parameters<Fetch>[0]): string {
  if (typeof entrada === "string") return entrada;
  if (entrada instanceof URL) return entrada.href;
  return entrada.url;
}

/** fetch que verifica cada destino contra la lista blanca antes de salir. */
export function crearFetchSeguro(lista: ListaBlanca, base: Fetch = globalThis.fetch): Fetch {
  return async (entrada, init) => {
    lista.verificarUrl(urlDe(entrada));
    // Sin redirecciones: una 3xx podría llevar a un host fuera de la lista.
    return base(entrada, { ...init, redirect: "error" });
  };
}

/**
 * Sustituye globalThis.fetch por la versión con candado, para que ni una dependencia
 * pueda salir a otro host. Devuelve una función que restaura el original (pruebas).
 */
export function instalarCandadoGlobal(lista: ListaBlanca): () => void {
  const original = globalThis.fetch;
  globalThis.fetch = crearFetchSeguro(lista, original);
  return () => {
    globalThis.fetch = original;
  };
}

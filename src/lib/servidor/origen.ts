import { isIP } from "node:net";

/**
 * De dónde viene una petición y a qué dirección pública responder (plan técnico de Acceso §4).
 * Reglas puras: reciben las cabeceras y el entorno; quien llama las obtiene con `headers()`.
 *
 * IP del cliente: solo la que fija la plataforma. En Vercel (`VERCEL=1`) es `x-vercel-forwarded-for`,
 * que Vercel escribe y el navegador no puede dictar. `x-forwarded-for` y `x-real-ip` los puede
 * mandar cualquiera, así que fuera de Vercel la IP es nula (los frenos usan entonces su clave «sin
 * IP»). Única excepción, solo fuera de Vercel: `CONFIAR_X_FORWARDED_FOR=1` lo enciende la app de las
 * pruebas e2e (playwright.config.ts), que manda una IP distinta por prueba para que los frenos de
 * intentos no se estorben entre sí. En Vercel esa variable no tiene efecto.
 *
 * Origen público (para armar enlaces y para WebAuthn): nunca `x-forwarded-host` ni
 * `x-forwarded-proto` tal cual.
 *  1. `URL_PUBLICA` (p. ej. https://gestor.ejemplo.mx) si está definida.
 *  2. Si no, el host de la petición SOLO si está en la lista blanca: `WEBAUTHN_ORIGENES` y, en
 *     Vercel, las direcciones del propio despliegue (`VERCEL_URL`, `VERCEL_BRANCH_URL`,
 *     `VERCEL_PROJECT_PRODUCTION_URL`). Si no está, el primero de la lista.
 *  3. Sin lista (local, e2e): el host de la petición (cabecera `host`), con http en localhost.
 */

type Cabeceras = Pick<Headers, "get">;
type Entorno = Readonly<Record<string, string | undefined>>;

export function enVercel(entorno: Entorno = process.env): boolean {
  return entorno.VERCEL === "1";
}

function primeraIp(valor: string | null | undefined): string | null {
  const ip = valor?.split(",")[0]?.trim();
  return ip && isIP(ip) ? ip : null;
}

/** IP del cliente fijada por la plataforma, o null si no hay una confiable. */
export function ipDelCliente(cabeceras: Cabeceras, entorno: Entorno = process.env): string | null {
  if (enVercel(entorno)) return primeraIp(cabeceras.get("x-vercel-forwarded-for"));
  if (entorno.CONFIAR_X_FORWARDED_FOR === "1" && !entorno.VERCEL_ENV)
    return primeraIp(cabeceras.get("x-forwarded-for"));
  return null;
}

/**
 * El origen de una IP para los frenos (cuarta auditoría, E; igual que app.origen_de_ip en la base):
 * IPv4 tal cual; IPv6 por su red /48 («2001:db8:1::/48»), así un cliente con muchas direcciones
 * (su /64 o su /56) es un solo origen. Una IPv4 dentro de IPv6 (::ffff:a.b.c.d) es esa IPv4. Null
 * sin IP o si no es una IP.
 */
export function origenDeIp(ip: string | null | undefined): string | null {
  const texto = ip?.trim().toLowerCase() ?? "";
  const tipo = isIP(texto);
  if (tipo === 4) return texto;
  if (tipo !== 6) return null;
  const mapeada = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(texto);
  if (mapeada) return mapeada[1];
  const sinZona = texto.split("%")[0];
  const [cabeza, cola] = sinZona.split("::");
  const partes = (t: string | undefined) => (t ? t.split(":") : []);
  const izquierda = partes(cabeza);
  // Una IPv4 al final ocupa dos grupos; para el /48 solo importan los tres primeros.
  const derecha = partes(cola).flatMap((g) => (g.includes(".") ? ["0", "0"] : [g]));
  const grupos = sinZona.includes("::")
    ? [
        ...izquierda,
        ...Array(Math.max(0, 8 - izquierda.length - derecha.length)).fill("0"),
        ...derecha,
      ]
    : izquierda.flatMap((g) => (g.includes(".") ? ["0", "0"] : [g]));
  return `${grupos
    .slice(0, 3)
    .map((g) => parseInt(g || "0", 16).toString(16))
    .join(":")}::/48`;
}

const HOST_VALIDO = /^[a-z0-9.-]+(:\d{1,5})?$|^\[[0-9a-f:.]+\](:\d{1,5})?$/i;

/** Origen (protocolo://host[:puerto]) de un texto, o null si no es una URL http(s). */
function origenDe(texto: string | undefined): string | null {
  const limpio = texto?.trim();
  if (!limpio) return null;
  try {
    const url = new URL(limpio.includes("://") ? limpio : `https://${limpio}`);
    return url.protocol === "https:" || url.protocol === "http:" ? url.origin : null;
  } catch {
    return null;
  }
}

function esLocal(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.startsWith("127.") ||
    hostname === "[::1]"
  );
}

/** Orígenes admitidos además de URL_PUBLICA: WEBAUTHN_ORIGENES y, en Vercel, los del despliegue. */
export function origenesPermitidos(entorno: Entorno = process.env): string[] {
  const configurados = (entorno.WEBAUTHN_ORIGENES ?? "").split(",");
  const delDespliegue = enVercel(entorno)
    ? [entorno.VERCEL_URL, entorno.VERCEL_BRANCH_URL, entorno.VERCEL_PROJECT_PRODUCTION_URL]
    : [];
  const lista = [...configurados, ...delDespliegue]
    .map((o) => origenDe(o))
    .filter((o): o is string => o !== null);
  return [...new Set(lista)];
}

/** Origen público para responder (enlaces, WebAuthn). Sin barra final. */
export function origenPublico(cabeceras: Cabeceras, entorno: Entorno = process.env): string {
  const fijo = origenDe(entorno.URL_PUBLICA);
  if (fijo) return fijo;

  // En Vercel el host lo reescribe la plataforma; fuera, solo `host` (nunca x-forwarded-host).
  const host = (
    (enVercel(entorno) ? cabeceras.get("x-forwarded-host") : null) ??
    cabeceras.get("host") ??
    "localhost"
  ).trim();
  const hostname = host.replace(/:\d+$/, "").toLowerCase();
  const candidato = HOST_VALIDO.test(host)
    ? origenDe(`${esLocal(hostname) && !enVercel(entorno) ? "http" : "https"}://${host}`)
    : null;

  const permitidos = origenesPermitidos(entorno);
  if (permitidos.length)
    return candidato && permitidos.includes(candidato) ? candidato : permitidos[0];
  if (enVercel(entorno))
    throw new Error("Sin URL_PUBLICA ni origen permitido para este despliegue.");
  return candidato ?? "http://localhost";
}

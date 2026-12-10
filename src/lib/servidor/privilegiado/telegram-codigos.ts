import { codigoConForma } from "@/lib/acceso/codigos";

/**
 * Envío de códigos de Acceso por Telegram Gateway (docs/especificacion/origen/acceso.md «Códigos
 * por Telegram»; maqueta acceso-telegram.html, secciones 1 y 4). No es un bot: el servicio de
 * códigos de verificación de Telegram escribe al número (chat de sistema «Verification Codes») con
 * un texto fijo que pone Telegram; solo va el código de 8 números.
 *
 * API (https://core.telegram.org/gateway/api, leída el 10 dic 2026): `https://gatewayapi.telegram.org/<método>`,
 * POST con JSON y `Authorization: Bearer <token>`; responde `{ ok, result | error }`.
 *   1. `checkSendAbility { phone_number }`: si se puede mandar, devuelve `request_id` (ahí se cobra).
 *   2. `sendVerificationMessage { phone_number, request_id, code, ttl, payload }`: con ese
 *      `request_id` no se cobra otra vez. `code` de 4 a 8 números; `ttl` de 30 a 3600 s (si no se
 *      entrega a tiempo, Telegram devuelve el cobro); `payload` no lo ve la persona.
 *   3. `checkVerificationStatus { request_id }`: el estado de entrega (`sent`, `delivered`,
 *      `read`, `expired`, `revoked`).
 * Supuesto: la documentación solo nombra el error `ACCESS_TOKEN_INVALID`; los de saldo y de número
 * sin Telegram se reconocen por su texto (BALANCE…, PHONE_NUMBER…), y lo demás es `fallo`.
 *
 * Reglas:
 * - `TELEGRAM_GATEWAY_TOKEN` (secreto de servidor). Sin él, falla cerrado y amable: «no configurado»
 *   (la interfaz ofrece compartir o imprimir) y no se llama a nadie.
 * - Tiempo de espera corto por llamada y SIN reintentos (un reintento podría cobrar dos veces).
 * - Nunca se registra el código ni el teléfono (ni en errores): solo el estado y el error del
 *   proveedor.
 * - El código de alta dura 7 días, pero el `ttl` del proveedor es de 1 hora como máximo: se usa el
 *   máximo; si no se entregó, el código sigue sirviendo para compartirlo a mano.
 * Quien llama (envio-codigos.ts) ya comprobó la sesión de la jefatura o del moderador y que la
 * base aceptó el código para esa persona.
 */

export const API_TELEGRAM_GATEWAY = "https://gatewayapi.telegram.org";
/** Tiempo de espera de cada llamada al proveedor. */
export const ESPERA_TELEGRAM_MS = 8000;
/** `ttl` del proveedor: el máximo (1 h) para el de alta; 10 min para el de PIN nuevo. */
export const TTL_TELEGRAM = { alta: 3600, pin: 600 } as const;

/** Lo que guarda la bitácora (public.envios_codigo.estado) para el canal 'telegram'. */
export type EstadoTelegram = "pendiente" | "entregado" | "sin_telegram" | "fallo" | "sin_saldo";

export interface ResultadoTelegram {
  /** «no_configurado»: sin token; no se intentó (no va a la bitácora). */
  estado: EstadoTelegram | "no_configurado";
  /** `request_id` del proveedor, si lo dio. */
  proveedorId: string | null;
  /** Error del proveedor (p. ej. «BALANCE_NOT_ENOUGH»), sin datos de la persona. */
  error: string | null;
}

type Entorno = Readonly<Record<string, string | undefined>>;

export interface OpcionesTelegram {
  entorno?: Entorno;
  /** Para las pruebas: el proveedor simulado. */
  fetch?: typeof fetch;
  esperaMs?: number;
}

/** ¿Hay token? (para que la interfaz sepa si ofrecer «Mandar por Telegram»). */
export function telegramConfigurado(entorno: Entorno = process.env): boolean {
  return Boolean(entorno.TELEGRAM_GATEWAY_TOKEN?.trim());
}

/** 10 dígitos de México → E.164 («+52» lo pone el servidor). */
export function telefonoE164(telefono: string): string {
  if (!/^\d{10}$/.test(telefono)) throw new Error("El teléfono son 10 números.");
  return `+52${telefono}`;
}

/** Error del proveedor → estado de la bitácora. */
export function estadoPorError(error: string | null | undefined): EstadoTelegram {
  const e = (error ?? "").toUpperCase();
  if (/BALANCE|FUNDS|MONEY|PAYMENT|INSUFFICIENT|NOT_ENOUGH/.test(e)) return "sin_saldo";
  if (/PHONE|NUMBER|USER|RECIPIENT|NOT_FOUND|UNREACHABLE|CANNOT_SEND|NOT_REGISTERED/.test(e))
    return "sin_telegram";
  return "fallo";
}

/** `delivery_status.status` → estado de la bitácora. */
export function estadoPorEntrega(status: string | null | undefined): EstadoTelegram {
  switch (status) {
    case "delivered":
    case "read":
      return "entregado";
    case "expired":
    case "revoked":
      return "fallo";
    default:
      return "pendiente";
  }
}

interface Respuesta {
  ok?: boolean;
  error?: string;
  result?: {
    request_id?: string;
    delivery_status?: { status?: string } | null;
  } | null;
}

/** Una llamada, sin reintento. Error de red, tiempo agotado o cuerpo ilegible: `null`. */
async function llamar(
  metodo: string,
  cuerpo: Record<string, unknown>,
  token: string,
  opciones: OpcionesTelegram,
): Promise<Respuesta | null> {
  const f = opciones.fetch ?? fetch;
  try {
    const r = await f(`${API_TELEGRAM_GATEWAY}/${metodo}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(opciones.esperaMs ?? ESPERA_TELEGRAM_MS),
      cache: "no-store",
    });
    const datos = (await r.json().catch(() => null)) as Respuesta | null;
    if (!datos || typeof datos !== "object") return null;
    return datos;
  } catch {
    return null;
  }
}

function avisar(metodo: string, estado: EstadoTelegram, error: string | null) {
  // Solo el método, el estado y el error del proveedor: nunca el código ni el teléfono.
  console.warn(`telegram-codigos: ${metodo} → ${estado}${error ? ` (${error.slice(0, 60)})` : ""}`);
}

/**
 * Manda el código de 8 números al teléfono (10 dígitos) por Telegram Gateway. Nunca lanza: todo
 * termina en un estado. `tipo` fija el `ttl` y el `payload` (sin datos de la persona).
 */
export async function mandarCodigoPorTelegram(
  datos: { telefono: string; codigo: string; tipo: "alta" | "pin" },
  opciones: OpcionesTelegram = {},
): Promise<ResultadoTelegram> {
  const token = (opciones.entorno ?? process.env).TELEGRAM_GATEWAY_TOKEN?.trim();
  if (!token) return { estado: "no_configurado", proveedorId: null, error: null };
  if (!codigoConForma(datos.codigo)) throw new Error("El código son 8 números.");
  const telefono = telefonoE164(datos.telefono);

  const revision = await llamar("checkSendAbility", { phone_number: telefono }, token, opciones);
  if (!revision) {
    avisar("checkSendAbility", "fallo", "sin respuesta");
    return { estado: "fallo", proveedorId: null, error: "sin respuesta" };
  }
  if (!revision.ok || !revision.result?.request_id) {
    const error = revision.error ?? "sin request_id";
    const estado = estadoPorError(revision.error);
    avisar("checkSendAbility", estado, error);
    return { estado, proveedorId: null, error };
  }
  const proveedorId = String(revision.result.request_id).slice(0, 128);

  const envio = await llamar(
    "sendVerificationMessage",
    {
      phone_number: telefono,
      request_id: proveedorId,
      code: datos.codigo,
      ttl: TTL_TELEGRAM[datos.tipo],
      payload: `argus:${datos.tipo}`,
    },
    token,
    opciones,
  );
  if (!envio) {
    avisar("sendVerificationMessage", "fallo", "sin respuesta");
    return { estado: "fallo", proveedorId, error: "sin respuesta" };
  }
  if (!envio.ok) {
    const estado = estadoPorError(envio.error);
    avisar("sendVerificationMessage", estado, envio.error ?? null);
    return { estado, proveedorId, error: envio.error ?? null };
  }
  return {
    estado: estadoPorEntrega(envio.result?.delivery_status?.status),
    proveedorId: String(envio.result?.request_id ?? proveedorId).slice(0, 128),
    error: null,
  };
}

/**
 * Estado de un envío ya hecho (`checkVerificationStatus`), para actualizar la bitácora. Null si
 * no hay token o el proveedor no responde.
 */
export async function estadoDelEnvio(
  proveedorId: string,
  opciones: OpcionesTelegram = {},
): Promise<EstadoTelegram | null> {
  const token = (opciones.entorno ?? process.env).TELEGRAM_GATEWAY_TOKEN?.trim();
  if (!token || !proveedorId) return null;
  const r = await llamar("checkVerificationStatus", { request_id: proveedorId }, token, opciones);
  if (!r?.ok) return null;
  return estadoPorEntrega(r.result?.delivery_status?.status);
}

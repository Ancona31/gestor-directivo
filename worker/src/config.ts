// Configuración solo por variables de entorno (ver .env.example).

export interface Config {
  urlBaseDatos: string;
  hostBaseDatos: string;
  telegramToken: string | null;
  resendClave: string | null;
  correoRemitente: string | null;
  /** Fuerza el transporte simulado en ambos canales aunque haya claves. */
  simulado: boolean;
  lote: number;
  intervaloMs: number;
  recibirTelegram: boolean;
}

export class ConfigInvalida extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = "ConfigInvalida";
  }
}

function entero(valor: string | undefined, defecto: number, min: number, max: number, nombre: string): number {
  if (valor === undefined || valor === "") return defecto;
  const n = Number(valor);
  if (!Number.isInteger(n) || n < min || n > max) throw new ConfigInvalida(`${nombre} debe ser un entero entre ${min} y ${max}`);
  return n;
}

const vacio = (v: string | undefined) => (v && v.trim() !== "" ? v.trim() : null);

export function leerConfig(env: Record<string, string | undefined> = process.env): Config {
  const urlBaseDatos = vacio(env.DATABASE_URL);
  if (!urlBaseDatos) throw new ConfigInvalida("Falta DATABASE_URL");
  let hostBaseDatos: string;
  try {
    hostBaseDatos = new URL(urlBaseDatos).hostname;
  } catch {
    throw new ConfigInvalida("DATABASE_URL no es una URL válida");
  }
  if (!hostBaseDatos) throw new ConfigInvalida("DATABASE_URL no trae host");

  const resendClave = vacio(env.RESEND_API_KEY);
  const correoRemitente = vacio(env.CORREO_REMITENTE);
  if (resendClave && !correoRemitente) throw new ConfigInvalida("Con RESEND_API_KEY también va CORREO_REMITENTE");

  const telegramToken = vacio(env.TELEGRAM_BOT_TOKEN);
  return {
    urlBaseDatos,
    hostBaseDatos,
    telegramToken,
    resendClave,
    correoRemitente,
    simulado: env.MODO_SIMULADO === "1",
    lote: entero(env.LOTE_MENSAJES, 20, 1, 100, "LOTE_MENSAJES"),
    intervaloMs: entero(env.INTERVALO_MS, 5_000, 500, 600_000, "INTERVALO_MS"),
    recibirTelegram: env.RECIBIR_TELEGRAM !== "0",
  };
}

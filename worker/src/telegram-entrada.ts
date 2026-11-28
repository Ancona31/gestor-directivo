import { codigoDeError, type Registro } from "./registro.js";
import type { ClienteTelegram } from "./transportes/telegram.js";
import type { Almacen, ResultadoVinculo } from "./tipos.js";

// Recepción por long polling (getUpdates). Solo chats privados y solo mensajes de texto.
// El texto del usuario nunca se guarda ni se registra: solo el comando reconocido.

export const RESPUESTAS = {
  vinculado: "Listo: este chat quedó vinculado a tu ficha del Gestor Directivo. Aquí recibirás recordatorios y avisos del servicio.",
  ya_vinculado: "Este chat ya está vinculado. No necesitas hacer nada más.",
  codigo_invalido: "El código no es válido o ya caducó. Pide uno nuevo a tu jefe de servicio.",
  demasiados_intentos: "Demasiados intentos. Espera una hora y vuelve a intentarlo con un código nuevo.",
  bienvenida: "Hola. Para vincular este chat usa el enlace o el código que te dio tu jefe de servicio.",
  neutro: "Gracias. Este canal solo envía avisos del servicio; no podemos responder mensajes por aquí.",
} as const;

export type Interpretado = { tipo: "start"; codigo: string | null } | { tipo: "ayuda" } | { tipo: "otro" };

/** "/start CODIGO", "/start@MiBot CODIGO", "/help"… El código: 4–64 caracteres [A-Za-z0-9_-]. */
export function interpretarTexto(texto: string): Interpretado {
  const t = texto.trim();
  const start = /^\/start(?:@\w+)?(?:\s+(\S+))?\s*$/i.exec(t);
  if (start) {
    const arg = start[1] ?? null;
    return { tipo: "start", codigo: arg && /^[A-Za-z0-9_-]{4,64}$/.test(arg) ? arg : null };
  }
  if (/^\/(help|ayuda)(?:@\w+)?\s*$/i.test(t)) return { tipo: "ayuda" };
  return { tipo: "otro" };
}

/**
 * Punto de extensión para pacientes (B-18): vincular con afiliación + CURP y autoconsulta.
 * Aún no implementado: siempre responde neutro y no revela nada.
 */
export interface ManejadorPacientes {
  manejar(chatId: number, texto: string): Promise<string>;
}

export const pacientesSinImplementar: ManejadorPacientes = {
  async manejar() {
    return RESPUESTAS.neutro;
  },
};

interface ActualizacionTelegram {
  update_id: number;
  message?: { chat?: { id?: number; type?: string }; text?: string };
}

export interface OpcionesEntrada {
  cliente: ClienteTelegram;
  almacen: Almacen;
  registro: Registro;
  pacientes?: ManejadorPacientes;
}

/** Procesa una actualización y devuelve la respuesta enviada (o null si se ignoró). */
export async function manejarActualizacion(o: OpcionesEntrada, u: ActualizacionTelegram): Promise<string | null> {
  const chat = u.message?.chat;
  const texto = u.message?.text;
  if (!chat?.id || chat.type !== "private" || typeof texto !== "string") return null;

  const cmd = interpretarTexto(texto);
  let respuesta: string;
  if (cmd.tipo === "start" && cmd.codigo) {
    const r: ResultadoVinculo = await o.almacen.vincularPersonal(chat.id, cmd.codigo);
    respuesta = RESPUESTAS[r];
    o.registro("info", "vinculo_telegram", { resultado: r });
  } else if (cmd.tipo === "start" || cmd.tipo === "ayuda") {
    await o.almacen.registrarEntrante(chat.id, cmd.tipo === "start" ? "start_sin_codigo" : "ayuda", "bienvenida");
    respuesta = RESPUESTAS.bienvenida;
  } else {
    respuesta = await (o.pacientes ?? pacientesSinImplementar).manejar(chat.id, texto);
    await o.almacen.registrarEntrante(chat.id, "otro", "respuesta_neutra");
  }

  await o.cliente.llamar("sendMessage", { chat_id: chat.id, text: respuesta });
  return respuesta;
}

/**
 * Bucle de long polling. El offset vive en memoria: tras un reinicio Telegram reentrega
 * lo no confirmado y la base lo tolera (un /start repetido responde "ya_vinculado").
 */
export async function escucharTelegram(o: OpcionesEntrada, senal: AbortSignal, esperaError = 5_000): Promise<void> {
  let offset = 0;
  while (!senal.aborted) {
    try {
      const r = await o.cliente.llamar<ActualizacionTelegram[]>(
        "getUpdates",
        { offset, timeout: 25, allowed_updates: ["message"] },
        senal,
      );
      if (!r.ok) {
        o.registro("aviso", "telegram_getupdates", { error: `telegram_http_${r.status}` });
        await dormir(r.retry_after ? r.retry_after * 1000 : esperaError, senal);
        continue;
      }
      for (const u of r.result ?? []) {
        offset = Math.max(offset, u.update_id + 1);
        try {
          await manejarActualizacion(o, u);
        } catch (e) {
          o.registro("error", "telegram_actualizacion", { error: codigoDeError(e) });
        }
      }
    } catch (e) {
      if (senal.aborted) break;
      if (e instanceof Error && e.name === "DestinoNoPermitido") throw e;
      o.registro("aviso", "telegram_getupdates", { error: codigoDeError(e) });
      await dormir(esperaError, senal);
    }
  }
}

export function dormir(ms: number, senal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (senal?.aborted) return resolve();
    const t = setTimeout(fin, ms);
    function fin() {
      clearTimeout(t);
      senal?.removeEventListener("abort", fin);
      resolve();
    }
    senal?.addEventListener("abort", fin, { once: true });
  });
}

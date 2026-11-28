import type { Fetch } from "../lista-blanca.js";
import type { MensajeTomado, ResultadoEnvio, Transporte } from "../tipos.js";

// API HTTP de Telegram con fetch, sin SDK. Texto plano (sin parse_mode): nada que escapar.

const BASE = "https://api.telegram.org";

export interface ClienteTelegram {
  llamar<T>(metodo: string, cuerpo: Record<string, unknown>, senal?: AbortSignal): Promise<RespuestaTelegram<T>>;
}

export interface RespuestaTelegram<T> {
  status: number;
  ok: boolean;
  result?: T;
  retry_after?: number;
}

export function crearClienteTelegram(token: string, fetchSeguro: Fetch): ClienteTelegram {
  return {
    async llamar<T>(metodo: string, cuerpo: Record<string, unknown>, senal?: AbortSignal) {
      const res = await fetchSeguro(`${BASE}/bot${token}/${metodo}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(cuerpo),
        signal: senal,
      });
      let json: { ok?: boolean; result?: T; parameters?: { retry_after?: number } } = {};
      try {
        json = (await res.json()) as typeof json;
      } catch {
        // cuerpo no JSON: se decide por el status
      }
      return { status: res.status, ok: res.ok && json.ok === true, result: json.result, retry_after: json.parameters?.retry_after };
    },
  };
}

/** 400 (chat inexistente) y 403 (el usuario bloqueó al bot) no se arreglan reintentando. */
export function clasificarTelegram(status: number): ResultadoEnvio {
  if (status >= 200 && status < 300) return { ok: true };
  const definitivo = status === 400 || status === 403 || status === 404;
  return { ok: false, error: `telegram_http_${status}`, definitivo };
}

export function crearTransporteTelegram(cliente: ClienteTelegram): Transporte {
  return {
    nombre: "telegram",
    async enviar(m: MensajeTomado): Promise<ResultadoEnvio> {
      try {
        const r = await cliente.llamar("sendMessage", {
          chat_id: Number(m.destino),
          text: m.texto,
          link_preview_options: { is_disabled: true },
        });
        if (r.ok) return { ok: true };
        return clasificarTelegram(r.status === 200 ? 502 : r.status);
      } catch (e) {
        if (e instanceof Error && e.name === "DestinoNoPermitido") throw e;
        return { ok: false, error: "telegram_red", definitivo: false };
      }
    },
  };
}

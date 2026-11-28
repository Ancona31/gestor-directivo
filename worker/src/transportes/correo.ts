import type { Fetch } from "../lista-blanca.js";
import type { MensajeTomado, ResultadoEnvio, Transporte } from "../tipos.js";

// API HTTP de Resend (POST /emails). Texto plano. La clave de idempotencia es el id del
// mensaje: si un envío quedó a medias y el mensaje se rescata, Resend no lo duplica.

export interface OpcionesCorreo {
  claveApi: string;
  remitente: string; // p. ej. "Gestor Directivo <avisos@tu-dominio>" (dominio verificado en Resend)
  fetchSeguro: Fetch;
}

export function clasificarResend(status: number): ResultadoEnvio {
  if (status >= 200 && status < 300) return { ok: true };
  const reintentable = status === 408 || status === 409 || status === 429 || status >= 500;
  return { ok: false, error: `resend_http_${status}`, definitivo: !reintentable };
}

export function crearTransporteCorreo(o: OpcionesCorreo): Transporte {
  return {
    nombre: "correo",
    async enviar(m: MensajeTomado): Promise<ResultadoEnvio> {
      try {
        const res = await o.fetchSeguro("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            authorization: `Bearer ${o.claveApi}`,
            "content-type": "application/json",
            "idempotency-key": `mensaje-${m.id}`,
          },
          body: JSON.stringify({ from: o.remitente, to: [m.destino], subject: m.asunto, text: m.texto }),
        });
        return clasificarResend(res.status);
      } catch (e) {
        if (e instanceof Error && e.name === "DestinoNoPermitido") throw e;
        return { ok: false, error: "resend_red", definitivo: false };
      }
    },
  };
}

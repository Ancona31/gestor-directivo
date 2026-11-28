import type { Registro } from "../registro.js";
import type { MensajeTomado, ResultadoEnvio, Transporte } from "../tipos.js";

// Transporte de desarrollo y pruebas: no sale a la red. Guarda en memoria lo "enviado"
// y deja en el log solo el id del mensaje (nunca el destino ni el texto).

export interface TransporteSimulado extends Transporte {
  readonly enviados: MensajeTomado[];
  /** Respuesta forzada para el siguiente envío y los demás (pruebas de reintento). */
  responder: (m: MensajeTomado) => ResultadoEnvio;
}

export function crearTransporteSimulado(canal: string, registro?: Registro): TransporteSimulado {
  const t: TransporteSimulado = {
    nombre: `simulado:${canal}`,
    enviados: [],
    responder: () => ({ ok: true }),
    async enviar(m) {
      const r = t.responder(m);
      if (r.ok) t.enviados.push(m);
      registro?.("info", "envio_simulado", { mensaje_id: m.id, canal, resultado: r.ok ? "ok" : r.error });
      return r;
    },
  };
  return t;
}

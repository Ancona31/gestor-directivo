import { codigoDeError, type Registro } from "./registro.js";
import type { Almacen, Canal, Transporte } from "./tipos.js";

export interface Despacho {
  tomados: number;
  enviados: number;
  reintentos: number;
  fallidos: number;
}

/**
 * Un ciclo del outbox: toma un lote (skip locked en la base), lo envía en orden y marca
 * cada resultado. Un error de un mensaje no detiene el lote. Un destino fuera de la lista
 * blanca es un fallo definitivo y se registra como error: es un defecto, no un tropiezo.
 */
export async function despacharLote(
  almacen: Almacen,
  transportes: Record<Canal, Transporte>,
  lote: number,
  registro: Registro,
): Promise<Despacho> {
  const mensajes = await almacen.tomarMensajes(lote);
  const d: Despacho = { tomados: mensajes.length, enviados: 0, reintentos: 0, fallidos: 0 };

  for (const m of mensajes) {
    let resultado;
    try {
      resultado = await transportes[m.canal].enviar(m);
    } catch (e) {
      const bloqueado = e instanceof Error && e.name === "DestinoNoPermitido";
      if (bloqueado) registro("error", "destino_bloqueado", { mensaje_id: m.id, canal: m.canal });
      resultado = { ok: false as const, error: bloqueado ? "destino_no_permitido" : codigoDeError(e), definitivo: bloqueado };
    }

    if (resultado.ok) {
      const marcado = await almacen.marcarEnviado(m.id, m.toma_id);
      if (marcado) d.enviados++;
      else registro("aviso", "toma_vencida", { mensaje_id: m.id, canal: m.canal });
      continue;
    }

    const estado = await almacen.marcarFallido(m.id, resultado.error, m.toma_id, resultado.definitivo);
    if (estado === "fallido") d.fallidos++;
    else if (estado === "pendiente") d.reintentos++;
    registro(estado === "fallido" ? "error" : "aviso", "envio_fallido", {
      mensaje_id: m.id, canal: m.canal, error: resultado.error, intentos: m.intentos, resultado: estado ?? "toma_vencida",
    });
  }
  return d;
}

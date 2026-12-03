"use server";

import { refresh } from "next/cache";
import {
  asignarPendiente,
  crearPendiente,
  crearPendientePrioritario,
  ErrorCenso,
} from "@/lib/datos/censo";
import { capturaConNombre } from "@/lib/datos/censo/exigir-captura";
import { ETIQUETA_PENDIENTE, type TipoPendiente } from "@/lib/dominio/censo";
import type { Resultado } from "./acciones";

/**
 * «Agregar pendiente» del jefe en UN paso (a1-ver-y-asignar, añadido B): elige el pendiente y, en
 * el mismo diálogo, a quién se asigna y/o si es prioritario. Sin nada elegido, la ficha sigue con
 * su camino de siempre (`crearPendienteAccion`); esto solo corre con alguna de las dos.
 *  - Prioritario: `fn_pendiente_prioritario_crear` (0380) crea, marca y dirige en una operación.
 *  - Solo asignado: `fn_crear_pendiente` y luego `fn_asignar_pendiente` (origen «jefe»), con la
 *    clave del toque. Si la asignación falla, el pendiente ya quedó: se dice, no se repite.
 * La base decide el papel (jefe o su suplente), el servicio y que el residente sea activo del
 * servicio; del cliente solo llegan ids.
 */

const SESION_VENCIDA = "Tu sesión terminó. Vuelve a entrar para seguir.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface AgregadoPorElJefe {
  id: string | null;
  texto: string;
  prioritario: boolean;
  /** Prioritarios abiertos del jefe (para el aviso), si fue prioritario. */
  activos: number | null;
  /** Se agregó pero no se pudo asignar: por qué. */
  sinAsignar: string | null;
}

export async function agregarPendienteDelJefeAccion(
  estanciaId: string,
  pedido: { tipo: TipoPendiente } | { texto: string },
  opciones: { para: string | null; prioritario: boolean; clave: string },
): Promise<Resultado<AgregadoPorElJefe>> {
  const texto = "texto" in pedido ? pedido.texto.trim() : null;
  if (texto !== null && !texto) return { ok: false, error: "Escribe el pendiente." };
  if (
    !UUID.test(estanciaId) ||
    !UUID.test(opciones.clave) ||
    (opciones.para !== null && !UUID.test(opciones.para))
  )
    return { ok: false, error: "No se entendió a quién asignar." };
  const que: { tipo: TipoPendiente; descripcion?: string } =
    texto !== null
      ? { tipo: "otro", descripcion: texto }
      : { tipo: (pedido as { tipo: TipoPendiente }).tipo };
  const etiqueta = texto ?? ETIQUETA_PENDIENTE[que.tipo];
  const s = await capturaConNombre();
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  try {
    if (opciones.prioritario) {
      const r = await crearPendientePrioritario(s.cliente, estanciaId, que, {
        nota: null,
        para: opciones.para,
        clave: opciones.clave,
      });
      refresh();
      return {
        ok: true,
        valor: {
          id: null,
          texto: etiqueta,
          prioritario: true,
          activos: r.activos,
          sinAsignar: null,
        },
      };
    }
    const p = await crearPendiente(s.cliente, estanciaId, que.tipo, {
      descripcion: que.descripcion,
    });
    let sinAsignar: string | null = null;
    if (opciones.para) {
      try {
        await asignarPendiente(s.cliente, p.id, opciones.para, opciones.clave);
      } catch (e) {
        sinAsignar =
          e instanceof ErrorCenso ? e.message : "No se pudo asignar. Revisa la conexión.";
      }
    }
    refresh();
    return {
      ok: true,
      valor: { id: p.id, texto: etiqueta, prioritario: false, activos: null, sinAsignar },
    };
  } catch (e) {
    if (e instanceof ErrorCenso) return { ok: false, error: e.message };
    return { ok: false, error: "No se pudo guardar. Revisa la conexión y vuelve a intentarlo." };
  }
}

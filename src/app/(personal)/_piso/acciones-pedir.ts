"use server";

import { refresh } from "next/cache";
import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { ErrorCenso, pedirPendiente } from "@/lib/datos/censo";
import { capturaConNombre } from "@/lib/datos/censo/exigir-captura";
import { leerResidentesParaAsignar, type ResidenteParaPedir } from "./residentes-para-asignar";
import { armarPedido, type PedidoPendiente } from "@/lib/dominio/censo";
import type { Resultado } from "./acciones";

/**
 * «Agregar pendiente» del médico de base (0352; entrevista del 2 dic, punto 17): lo pide a su
 * nombre («Solicitado por Dra. Cámara») y, si quiere, lo asigna a un residente. Quién pide sale de
 * la sesión; la base (app.fn_pedir_pendiente) vuelve a comprobar que sea médico de base del
 * servicio y que el residente sea activo del mismo servicio.
 */

export type { ResidenteParaPedir };

export interface PreparacionPedido {
  /** Quien abre el diálogo es médico de base: sus pendientes llevan su leyenda y se asignan. */
  medicoBase: boolean;
  /** Su nombre completo («Dra. Ana Cámara Ruiz»), para decir cómo quedará la leyenda. */
  nombre: string | null;
  residentes: ResidenteParaPedir[];
}

const NADA: PreparacionPedido = { medicoBase: false, nombre: null, residentes: [] };
const SESION_VENCIDA = "Tu sesión terminó. Vuelve a entrar para seguir.";

/**
 * Al abrir el diálogo: ¿quien mira es médico de base? Si lo es, los residentes activos de su
 * servicio (los de la guardia de ahora primero). Solo lectura, con la RLS de la sesión.
 */
export async function prepararPedidoAccion(): Promise<Resultado<PreparacionPedido>> {
  const s = await capturaConNombre();
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  const yo = s.captura.personalId;
  if (!yo || s.captura.tipo === "jefe") return { ok: true, valor: NADA };
  try {
    const { data: mio } = await s.cliente
      .from("personal_lista")
      .select("tipo, nombre_completo")
      .eq("id", yo)
      .maybeSingle();
    if (mio?.tipo !== "medico_base") return { ok: true, valor: NADA };
    const residentes = await leerResidentesParaAsignar(s.cliente);
    return { ok: true, valor: { medicoBase: true, nombre: mio.nombre_completo, residentes } };
  } catch {
    return { ok: false, error: "No se pudo leer la lista de residentes. Revisa la conexión." };
  }
}

/**
 * Pide el pendiente (n1: siempre su texto y su tipo; la interconsulta con su servicio, los donadores
 * con sus paquetes) y, si se eligió, lo asigna.
 * `clave`: la del toque, para que un doble toque o un reintento no dupliquen nada.
 */
export async function pedirPendienteAccion(
  estanciaId: string,
  pedido: PedidoPendiente,
  para: string | null,
  clave: string,
): Promise<Resultado<{ id: string; texto: string }>> {
  const armado = armarPedido(pedido);
  if (!armado.ok) return { ok: false, error: armado.error };
  const { nombre, ...que } = armado.valor;
  const s = await capturaConNombre();
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  try {
    const r = await pedirPendiente(s.cliente, estanciaId, que, { para, clave });
    refresh();
    return { ok: true, valor: { id: r.pendienteId, texto: nombre } };
  } catch (e) {
    if (e instanceof ErrorCenso) return { ok: false, error: e.message };
    return { ok: false, error: "No se pudo guardar. Revisa la conexión y vuelve a intentarlo." };
  }
}

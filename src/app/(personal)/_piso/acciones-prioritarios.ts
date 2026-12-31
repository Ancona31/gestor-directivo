"use server";

import { refresh } from "next/cache";
import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import {
  crearPendientePrioritario,
  dirigirPrioritario,
  enteradoPrioritarios,
  ErrorCenso,
  fallaCenso,
  leerVersionPrioritarios,
  marcarPrioritario,
  quitarPrioridad,
  reintentarPrioritario,
  tomarPrioritario,
  type MarcaHecha,
} from "@/lib/datos/censo";
import { capturaConNombre, type ClienteDeCaptura } from "@/lib/datos/censo/exigir-captura";
import { decirNoSePudoPrioritario } from "@/lib/datos/pendientera/no-se-pudo";
import { clienteServidor } from "@/lib/datos/servidor";
import { armarPedido, type PedidoPendiente } from "@/lib/dominio/censo";
import type { MotivoNoSePudo } from "@/lib/dominio/prioritarios";
import type { Resultado } from "./acciones";
import type { RespuestaNoSePudo } from "./cola-de-no-se-pudo";
import { leerResidentesParaAsignar, type ResidenteParaPedir } from "./residentes-para-asignar";

/**
 * Prioritarios del jefe (0380) desde las pantallas del piso y el tablero. Cada operación corre con
 * la sesión de quien toca; la base decide el papel (solo el jefe o su suplente marca, dirige y
 * quita; solo un residente toma o dice «no se pudo»), el servicio y la persona. Nada de esto
 * llega del cliente más que los ids de lo que se tocó.
 */

const SESION_VENCIDA = "Tu sesión terminó. Vuelve a entrar para seguir.";
const SIN_RED = "No se pudo guardar. Revisa la conexión y vuelve a intentarlo.";

async function hacer<T>(
  accion: (cliente: ClienteDeCaptura) => Promise<T>,
  refrescar = true,
): Promise<Resultado<T>> {
  const s = await capturaConNombre();
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  try {
    const valor = await accion(s.cliente);
    if (refrescar) refresh();
    return { ok: true, valor };
  } catch (e) {
    if (e instanceof ErrorCenso) {
      // El prioritario cambió mientras se miraba (ya se resolvió, lo quitó el jefe…): datos frescos.
      if (e.codigo === "regla" || e.codigo === "no_encontrado" || e.codigo === "ya_hecho")
        refresh();
      return fallaCenso(e);
    }
    return { ok: false, error: SIN_RED };
  }
}

/**
 * Versión de los prioritarios del servicio para el sondeo de la pantalla (cada 25 s con la pestaña
 * a la vista). Una lectura barata; si cambió, la pantalla pide datos frescos. Sin sesión: null.
 */
export async function versionPrioritariosAccion(): Promise<string | null> {
  // Una sola lectura: la base exige la sesión del servicio (42501 si no hay) y no marca actividad
  // (el bloqueo por inactividad sigue contando aunque la pestaña pregunte).
  try {
    return await leerVersionPrioritarios(await clienteServidor());
  } catch {
    return null;
  }
}

/** «Voy yo». Si otra persona ganó el toque, dice quién («Ya lo tomó …»); no es error. */
export async function tomarPrioritarioAccion(
  prioridadId: string,
): Promise<Resultado<{ tomada: boolean; loTiene: string | null }>> {
  return hacer((c) => tomarPrioritario(c, prioridadId));
}

/** «No se pudo» con motivo de un toque y nota opcional; le llega al jefe en el acto. */
export async function noSePudoAccion(
  prioridadId: string,
  motivo: MotivoNoSePudo,
  nota: string | null,
  /** Solo al reintentar: la hora de la lectura que se veía al decirlo (`decirNoSePudoPrioritario`). */
  desde: string | null = null,
): Promise<RespuestaNoSePudo> {
  const s = await capturaConNombre();
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  try {
    const a = { prioridadId, motivo, nota, desde };
    const d = await decirNoSePudoPrioritario(s.cliente, s.captura.personalId, a);
    refresh();
    return d.guardado ? { ok: true } : { ...fallaCenso(d.error), abiertos: d.abiertos };
  } catch {
    return { ok: false, error: SIN_RED };
  }
}

/** «Enterado»: registra los avisos que vio quien mira (una vez por persona y ronda). */
export async function enteradoAccion(
  claves: { prioridad_id: string; ronda: number; desde: string }[],
): Promise<Resultado<number>> {
  if (!Array.isArray(claves) || claves.length === 0) return { ok: true, valor: 0 };
  return hacer((c) => enteradoPrioritarios(c, claves.slice(0, 50)), false);
}

// ── Jefe ───────────────────────────────────────────────────────────────────────
export interface PreparacionPrioritario {
  residentes: ResidenteParaPedir[];
}

/** Al abrir «Marcar como prioritario» o «Dirigir»: los residentes (la guardia de ahora primero). */
export async function prepararPrioritarioAccion(): Promise<Resultado<PreparacionPrioritario>> {
  const s = await capturaConNombre();
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  try {
    return { ok: true, valor: { residentes: await leerResidentesParaAsignar(s.cliente) } };
  } catch {
    return { ok: false, error: "No se pudo leer la lista de residentes. Revisa la conexión." };
  }
}

export async function marcarPrioritarioAccion(
  pendienteId: string,
  opciones: { nota: string | null; para: string | null; clave: string },
): Promise<Resultado<MarcaHecha>> {
  return hacer((c) => marcarPrioritario(c, pendienteId, opciones));
}

export async function crearPrioritarioAccion(
  estanciaId: string,
  pedido: PedidoPendiente,
  opciones: { nota: string | null; para: string | null; clave: string },
): Promise<Resultado<MarcaHecha>> {
  const armado = armarPedido(pedido);
  if (!armado.ok) return { ok: false, error: armado.error };
  const { tipo, descripcion, datos } = armado.valor;
  return hacer((c) =>
    crearPendientePrioritario(c, estanciaId, { tipo, descripcion, datos }, opciones),
  );
}

export async function dirigirPrioritarioAccion(
  prioridadId: string,
  para: string | null,
): Promise<Resultado> {
  return hacer(async (c) => {
    await dirigirPrioritario(c, prioridadId, para);
    return undefined;
  });
}

export async function reintentarPrioritarioAccion(prioridadId: string): Promise<Resultado> {
  return hacer(async (c) => {
    await reintentarPrioritario(c, prioridadId);
    return undefined;
  });
}

export async function quitarPrioridadAccion(prioridadId: string): Promise<Resultado> {
  return hacer(async (c) => {
    await quitarPrioridad(c, prioridadId);
    return undefined;
  });
}

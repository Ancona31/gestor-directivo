"use server";

import { clienteServidor } from "@/lib/datos/servidor";
import * as casos from "@/lib/datos/quirofano/colegiada-pendientes-operaciones";
import type { DatosPendiente } from "@/lib/datos/quirofano/colegiada-pendientes-operaciones";
import type {
  LugarColegiado,
  ResultadoColegiada,
} from "@/lib/datos/quirofano/colegiada-tablero-operaciones";
import type { VistoYClave } from "@/lib/datos/quirofano/colegiada-enlace";
import type { PendienteVista } from "@/lib/dominio/quirofano/choque-pendiente";
import type { MisPendientes } from "@/lib/dominio/quirofano/colegiada/pendientes";

/**
 * Acciones de las cirugías pendientes de programar de la colegiada (E4K, 1121). Aquí solo se pone
 * el cliente de la sesión: validación, llamada a la base y mensajes viven en
 * `src/lib/datos/quirofano/colegiada-pendientes-operaciones.ts`. Quién puede cada cosa lo decide
 * la base (el médico de la colegiada, su servicio del hospital; el moderador solo lee). No
 * refrescan: la pantalla pide datos frescos y el canal `quirofano:<unidad>` avisa a las demás.
 */

export type { DatosPendiente } from "@/lib/datos/quirofano/colegiada-pendientes-operaciones";

/** Para la pantalla que ya está abierta (cajón del tablero, «Anotar otra»): la lista fresca. */
export async function leerMisPendientesAccion(): Promise<MisPendientes | null> {
  return casos.leerMisPendientes(await clienteServidor());
}

export async function anotarPendienteAccion(d: {
  datos: DatosPendiente;
  clave: string;
}): Promise<ResultadoColegiada<{ id: string }>> {
  return casos.anotarPendiente(await clienteServidor(), d);
}

export async function editarPendienteAccion(
  id: string,
  datos: DatosPendiente,
  versionActual?: number | null,
  x: VistoYClave<Partial<PendienteVista>> = {},
): Promise<ResultadoColegiada> {
  return casos.editarPendiente(await clienteServidor(), id, datos, versionActual, x);
}

export async function quitarPendienteAccion(
  id: string,
  versionActual?: number | null,
  x: VistoYClave<{ cirugia: PendienteVista }> = {},
): Promise<ResultadoColegiada<{ version: number }>> {
  return casos.quitarPendiente(await clienteServidor(), id, versionActual, x);
}

export async function restaurarPendienteAccion(
  id: string,
  x: VistoYClave<{ quitada: number }> = {},
): Promise<ResultadoColegiada> {
  return casos.restaurarPendiente(await clienteServidor(), id, x);
}

export async function programarPendienteAccion(d: {
  id: string;
  lugar: LugarColegiado;
  duracionMin: number;
  version?: number | null;
  clave: string;
}): Promise<ResultadoColegiada<{ programacionId: string; estado: string }>> {
  return casos.programarPendiente(await clienteServidor(), d);
}

export async function solicitarPendienteAccion(d: {
  id: string;
  lugar: LugarColegiado;
  duracionMin: number;
  motivo: string;
  clave: string;
}): Promise<ResultadoColegiada<{ id: string }>> {
  return casos.solicitarPendiente(await clienteServidor(), d);
}

export async function regresarAPendientesAccion(
  programacionId: string,
  versionActual?: number | null,
): Promise<ResultadoColegiada<{ pendienteId: string }>> {
  return casos.regresarAPendientes(await clienteServidor(), programacionId, versionActual);
}

"use server";

import { refresh } from "next/cache";
import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { capturaConNombre } from "@/lib/datos/censo/exigir-captura";
import {
  leerUrgenciaRegistrada,
  registrarUrgencia,
  SESION_VENCIDA,
  type HechoUrgencia,
} from "@/lib/datos/quirofano/urgencias-operaciones";
import type { CargaUrgencia } from "@/lib/dominio/quirofano/urgencias";

/**
 * Acciones de la cirugía de urgencia (0950). La base decide todo con la sesión: quién la registra
 * (cualquiera del servicio con su nombre: jefe, médico de base o residente), el servicio y la unidad
 * (nunca del navegador), el paciente (del censo del servicio, o nuevo dentro de la unidad), la
 * guardia en la que cuenta. Es un registro: no ocupa sala.
 *
 *  - solicitarUrgencia(carga, clave)   registra; la misma clave no duplica. Devuelve la urgencia.
 * La validación, la llamada a la base y los mensajes viven en
 * `src/lib/datos/quirofano/urgencias-operaciones.ts`; aquí solo la sesión y el refresco.
 * El paquete impreso lo sirve `GET /api/quirofano/pdf?tipo=paquete_urgencia&cirugia=<cirugía>`.
 */

export type { HechoUrgencia } from "@/lib/datos/quirofano/urgencias-operaciones";

export async function solicitarUrgencia(
  carga: CargaUrgencia,
  clave: string,
): Promise<HechoUrgencia> {
  const s = await capturaConNombre();
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  const r = await registrarUrgencia(s.cliente, carga, clave);
  if (!r.ok) return r;
  const leida = await leerUrgenciaRegistrada(s.cliente, r.cirugiaId);
  refresh();
  return leida;
}

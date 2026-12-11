"use server";

import { refresh } from "next/cache";
import { capturaConNombre } from "@/lib/datos/censo/exigir-captura";
import {
  urgenciaDeLaBase,
  type CargaUrgencia,
  type Urgencia,
} from "@/lib/dominio/quirofano/urgencias";

/**
 * Acciones de la cirugía de urgencia (0950). La base decide todo con la sesión: quién la registra
 * (cualquiera del servicio con su nombre: jefe, médico de base o residente), el servicio y la unidad
 * (nunca del navegador), el paciente (del censo del servicio, o nuevo dentro de la unidad), la
 * guardia en la que cuenta. Es un registro: no ocupa sala.
 *
 *  - solicitarUrgencia(carga, clave)   registra; la misma clave no duplica. Devuelve la urgencia.
 * El paquete impreso lo sirve `GET /api/quirofano/pdf?tipo=paquete_urgencia&cirugia=<cirugía>`.
 */

export type HechoUrgencia =
  { ok: true; urgencia: Urgencia } | { ok: false; error: string; sesionVencida?: boolean };

const SESION_VENCIDA = "Tu sesión terminó. Vuelve a entrar para seguir.";
const NO_SE_PUDO = "No se pudo. Revisa la conexión y vuelve a intentarlo.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface ErrorBase {
  code?: string;
  message?: string;
}

/** El mensaje de la base ya viene en llano (22023, P0001); los demás, uno fijo. */
function mensaje(error: ErrorBase | null): string {
  if (!error) return NO_SE_PUDO;
  if (error.code === "42501") return "Solo el personal médico del servicio registra urgencias.";
  if (error.code === "P0002") return "Ese paciente ya no está en el censo. Vuelve a cargar.";
  if ((error.code === "22023" || error.code === "P0001") && error.message) return error.message;
  return NO_SE_PUDO;
}

export async function solicitarUrgencia(
  carga: CargaUrgencia,
  clave: string,
): Promise<HechoUrgencia> {
  if (!UUID.test(clave) || !carga || typeof carga !== "object")
    return { ok: false, error: NO_SE_PUDO };
  const s = await capturaConNombre();
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  const { data, error } = await s.cliente.schema("app").rpc("fn_solicitar_urgencia", {
    p_paciente: carga.p_paciente,
    p_datos: carga.p_datos,
    p_clave: clave,
  });
  if (error || typeof data !== "string") return { ok: false, error: mensaje(error) };
  // La urgencia recién registrada, como la ve la lista (con su guardia y su folio).
  const { data: lista } = await s.cliente.schema("app").rpc("urgencias_de_la_guardia");
  const todas = [
    ...((lista as { urgencias?: unknown[] } | null)?.urgencias ?? []),
    ...((lista as { sin_cerrar?: unknown[] } | null)?.sin_cerrar ?? []),
  ]
    .map(urgenciaDeLaBase)
    .filter((u): u is Urgencia => u !== null);
  const urgencia = todas.find((u) => u.cirugiaId === data);
  refresh();
  if (!urgencia) return { ok: false, error: "Se registró, pero no se pudo leer. Vuelve a cargar." };
  return { ok: true, urgencia };
}

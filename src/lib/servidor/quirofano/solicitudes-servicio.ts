"use server";

import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { capturaVigente } from "@/lib/datos/censo/exigir-captura";
import { buscarEnAnteriores, leerConcentrado } from "@/lib/datos/quirofano/solicitudes-servicio";
import {
  NO_SE_PUDO,
  SESION_VENCIDA,
  type Hecho,
} from "@/lib/datos/quirofano/solicitud-externa-operaciones";
import type { SolicitudServicio, TramoConcentrado } from "@/lib/dominio/quirofano/concentrado";

/**
 * Quirófano › Solicitudes: lo que la pantalla pide sin recargarse. Quién puede (jefe y suplente; con
 * `mias`, el médico las suyas) y de qué servicio lo decide la base; aquí solo se comprueba la sesión.
 */

/** «Ver más»: las cerradas del tramo que sigue a los meses ya mostrados. */
export async function verMasCerradas(
  meses: number,
  mias = false,
): Promise<Hecho<TramoConcentrado>> {
  if (!Number.isInteger(meses) || meses <= 0) return { ok: false, error: NO_SE_PUDO };
  const s = await capturaVigente();
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  try {
    return { ok: true, valor: await leerConcentrado(s.cliente, meses, mias === true) };
  } catch {
    return { ok: false, error: NO_SE_PUDO };
  }
}

/** El buscador, en las cerradas que no se han cargado. */
export async function buscarCerradasAnteriores(
  texto: string,
  meses: number,
  mias = false,
): Promise<Hecho<{ total: number; solicitudes: SolicitudServicio[] }>> {
  const s = await capturaVigente();
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  try {
    return {
      ok: true,
      valor: await buscarEnAnteriores(s.cliente, String(texto ?? ""), meses, mias === true),
    };
  } catch {
    return { ok: false, error: NO_SE_PUDO };
  }
}

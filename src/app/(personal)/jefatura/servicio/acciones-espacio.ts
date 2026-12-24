"use server";

import { refresh } from "next/cache";
import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR, comprobar } from "@/lib/acceso/sin-comprobar";
import { configurarCuotaAdjuntos, ErrorCenso } from "@/lib/datos/censo";
import { clienteServidor } from "@/lib/datos/servidor";
import { jefeVigente } from "@/lib/datos/sesion";
import type { Resultado } from "../acciones";

/**
 * Espacio para estudios y fotos de cada internamiento (f1, 0660; de fábrica 150 archivos y
 * 60 MB). Solo el jefe y solo de su servicio: la base (app.es_jefe y el servicio de la sesión) es
 * la barrera; aquí solo se da un mensaje claro.
 */
export async function espacioAdjuntosAccion(
  archivos: number,
  mb: number,
): Promise<Resultado<{ archivos: number; mb: number }>> {
  if (!Number.isInteger(archivos) || archivos < 1 || archivos > 500)
    return { ok: false, error: "Los archivos van de 1 a 500 por internamiento." };
  if (!Number.isInteger(mb) || mb < 1 || mb > 2000)
    return { ok: false, error: "El espacio va de 1 a 2000 MB por internamiento." };
  const cliente = await clienteServidor();
  const j = await comprobar(jefeVigente(cliente));
  if (j === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!j) return { ok: false, error: "Tu sesión de jefe terminó. Vuelve a entrar." };
  try {
    const valor = await configurarCuotaAdjuntos(cliente, archivos, mb);
    refresh();
    return { ok: true, valor };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof ErrorCenso ? e.message : "No se pudo guardar. Vuelve a intentarlo.",
    };
  }
}

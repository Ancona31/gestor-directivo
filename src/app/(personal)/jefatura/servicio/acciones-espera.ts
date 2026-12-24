"use server";

import { refresh } from "next/cache";
import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR, comprobar } from "@/lib/acceso/sin-comprobar";
import { configurarAlertaEsperaCama, ErrorCenso } from "@/lib/datos/censo";
import { clienteServidor } from "@/lib/datos/servidor";
import { jefeVigente } from "@/lib/datos/sesion";
import type { Resultado } from "../acciones";

/**
 * Umbral de "lleva mucho esperando cama" (0193; 1 a 72 h, de fábrica 8). Solo el jefe: la base
 * (app.es_jefe) es la barrera; aquí solo se da un mensaje claro.
 */
export async function alertaEsperaCamaAccion(horas: number): Promise<Resultado<number>> {
  if (!Number.isInteger(horas) || horas < 1 || horas > 72)
    return { ok: false, error: "El umbral va de 1 a 72 horas." };
  const cliente = await clienteServidor();
  const j = await comprobar(jefeVigente(cliente));
  if (j === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!j) return { ok: false, error: "Tu sesión de jefe terminó. Vuelve a entrar." };
  try {
    const valor = await configurarAlertaEsperaCama(cliente, horas);
    refresh();
    return { ok: true, valor };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof ErrorCenso ? e.message : "No se pudo guardar. Vuelve a intentarlo.",
    };
  }
}

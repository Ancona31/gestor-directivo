"use server";

import { refresh } from "next/cache";
import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR, comprobar } from "@/lib/acceso/sin-comprobar";
import { ErrorCenso } from "@/lib/datos/censo";
import { configurarCorteEntrega } from "@/lib/datos/guardias";
import { clienteServidor } from "@/lib/datos/servidor";
import { jefeVigente } from "@/lib/datos/sesion";
import { HORAS_CORTE_ENTREGA } from "@/lib/dominio/tablero";
import type { Resultado } from "../acciones";

/**
 * Hora de corte de la entrega de guardia (0219): hasta cuándo la guardia saliente puede cerrar la
 * entrega de las 07:00. Solo el jefe: la base (app.es_jefe) es la barrera; aquí solo se da un
 * mensaje claro.
 */
export async function corteEntregaAccion(hora: string): Promise<Resultado<string>> {
  if (!(HORAS_CORTE_ENTREGA as readonly string[]).includes(hora))
    return { ok: false, error: "Esa hora de corte no es válida." };
  const cliente = await clienteServidor();
  const j = await comprobar(jefeVigente(cliente));
  if (j === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!j) return { ok: false, error: "Tu sesión de jefe terminó. Vuelve a entrar." };
  try {
    const valor = await configurarCorteEntrega(cliente, hora);
    refresh();
    return { ok: true, valor };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof ErrorCenso ? e.message : "No se pudo guardar. Vuelve a intentarlo.",
    };
  }
}

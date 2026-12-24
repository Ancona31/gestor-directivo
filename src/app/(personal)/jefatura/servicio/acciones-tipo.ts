"use server";

import { refresh } from "next/cache";
import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR, comprobar } from "@/lib/acceso/sin-comprobar";
import { ErrorCenso } from "@/lib/datos/censo";
import { clienteServidor } from "@/lib/datos/servidor";
import { jefeVigente } from "@/lib/datos/sesion";
import { elegirTipoHospital } from "@/lib/datos/tipo-hospital";
import { esTipoHospital, type TipoDelServicio } from "@/lib/dominio/tipo-hospital";
import type { Resultado } from "../acciones";

/**
 * Tipo de hospital (0205). Solo el jefe titular (1100): la base (app.fn_elegir_tipo_hospital y la
 * unidad del servicio de la sesión) es la barrera; aquí solo se da un mensaje claro. `null` lo
 * quita (deshacer).
 */
export async function tipoHospitalAccion(tipo: string | null): Promise<Resultado<TipoDelServicio>> {
  if (tipo !== null && !esTipoHospital(tipo))
    return { ok: false, error: "Ese tipo de hospital no existe." };
  const cliente = await clienteServidor();
  const j = await comprobar(jefeVigente(cliente));
  if (j === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!j) return { ok: false, error: "Tu sesión de jefe terminó. Vuelve a entrar." };
  if (!j.titular) return { ok: false, error: "Solo el jefe titular cambia el tipo de hospital." };
  try {
    const valor = await elegirTipoHospital(cliente, tipo);
    refresh();
    return { ok: true, valor };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof ErrorCenso ? e.message : "No se pudo guardar. Vuelve a intentarlo.",
    };
  }
}

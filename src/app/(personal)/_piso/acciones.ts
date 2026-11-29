"use server";

import { refresh } from "next/cache";
import {
  cambiarEstado,
  crearPendiente,
  deshacerPendiente,
  ErrorCenso,
  leerRegistroEstancia,
  marcarGrave,
  marcarPreparacion,
  resolverPendiente,
  type CambioRegistro,
} from "@/lib/datos/censo";
import { capturaVigente } from "@/lib/datos/censo/exigir-captura";
import type { TareaPreparacion, TipoPendiente } from "@/lib/dominio/censo";

/**
 * Operaciones de un toque de las pantallas del piso. Corren con la sesión de quien toca
 * (dispositivo del personal o jefe con su cuenta); la base (app.exigir_captura, RLS) es la
 * barrera. Cada una devuelve lo necesario para deshacerla y pide datos frescos al terminar.
 */

export type Resultado<T = undefined> =
  { ok: true; valor: T } | { ok: false; error: string; sesionVencida?: boolean };

const SESION_VENCIDA = "Tu sesión terminó. Vuelve a entrar para seguir.";

async function conCaptura<T>(
  hacer: (
    cliente: NonNullable<Awaited<ReturnType<typeof capturaVigente>>>["cliente"],
  ) => Promise<T>,
  refrescar = true,
): Promise<Resultado<T>> {
  const s = await capturaVigente();
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  try {
    const valor = await hacer(s.cliente);
    if (refrescar) refresh();
    return { ok: true, valor };
  } catch (e) {
    if (e instanceof ErrorCenso) {
      if (e.codigo === "conflicto_version") refresh();
      return { ok: false, error: e.message };
    }
    return { ok: false, error: "No se pudo guardar. Revisa la conexión y vuelve a intentarlo." };
  }
}

/** Resolver con un toque. Devuelve el encadenado ("¿ya se tomaron?") si se abrió. */
export async function resolverPendienteAccion(
  pendienteId: string,
): Promise<Resultado<{ siguiente: string | null }>> {
  return conCaptura(async (c) => {
    const r = await resolverPendiente(c, pendienteId);
    return { siguiente: r.siguiente ? r.siguiente.id : null };
  });
}

export async function deshacerPendienteAccion(pendienteId: string): Promise<Resultado> {
  return conCaptura(async (c) => {
    await deshacerPendiente(c, pendienteId);
    return undefined;
  });
}

export async function crearPendienteAccion(
  estanciaId: string,
  tipo: TipoPendiente,
): Promise<Resultado<{ id: string }>> {
  return conCaptura(async (c) => ({ id: (await crearPendiente(c, estanciaId, tipo)).id }));
}

export async function marcarPreparacionAccion(
  cirugiaId: string,
  tarea: TareaPreparacion,
  hecho: boolean,
): Promise<Resultado> {
  return conCaptura(async (c) => {
    await marcarPreparacion(c, cirugiaId, tarea, hecho);
    return undefined;
  });
}

/** Marcar grave exige motivo; quitarlo, no (queda en la bitácora a nombre de quien lo quita). */
export async function marcarGraveAccion(
  estanciaId: string,
  grave: boolean,
  motivo?: string,
): Promise<Resultado> {
  const limpio = motivo?.trim();
  if (grave && !limpio) return { ok: false, error: "Escribe el motivo." };
  return conCaptura(async (c) => {
    await marcarGrave(c, estanciaId, grave, limpio);
    return undefined;
  });
}

/**
 * "Marcar listo para alta" (siguiente paso de un paciente en evolución). Devuelve el estado y
 * motivo anteriores para deshacer.
 */
export async function listoParaAltaAccion(
  estanciaId: string,
  version: number,
): Promise<Resultado<{ version: number }>> {
  return conCaptura(async (c) => {
    const e = await cambiarEstado(c, estanciaId, "listo_para_alta", { version });
    return { version: e.version };
  });
}

/** Deshace "listo para alta": regresa a "en evolución" con su motivo (queda en el historial). */
export async function regresarAEvolucionAccion(
  estanciaId: string,
  motivo: string,
  version: number,
): Promise<Resultado> {
  return conCaptura(async (c) => {
    await cambiarEstado(c, estanciaId, "en_evolucion", { motivo, version });
    return undefined;
  });
}

/** Registro de cambios de la ficha ("Más"); solo lectura, no refresca. */
export async function leerRegistroAccion(estanciaId: string): Promise<Resultado<CambioRegistro[]>> {
  return conCaptura((c) => leerRegistroEstancia(c, estanciaId), false);
}

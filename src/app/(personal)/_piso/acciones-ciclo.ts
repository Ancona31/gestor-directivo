"use server";

import { refresh } from "next/cache";
import {
  asignarPendiente,
  capturarValoracion,
  decidirPendiente,
  ErrorCenso,
  solicitarSinImprimir,
} from "@/lib/datos/censo";
import { capturaConNombre } from "@/lib/datos/censo/exigir-captura";
import type { ResultadoValoracion, TipoValoracion } from "@/lib/dominio/censo";
import { leerResidentesParaAsignar, type ResidenteParaPedir } from "./residentes-para-asignar";
import type { Resultado } from "./acciones";

/**
 * Pendientes que cierran su ciclo con un formato (0401): el primer tiempo sin hoja, el cierre del
 * segundo («Ya está», «Ya se transfundió», la valoración) y asignar (jefe y médico de base). Con la
 * sesión de quien toca; la base decide quién puede (los médicos de base no completan).
 */

const SESION_VENCIDA = "Tu sesión terminó. Vuelve a entrar para seguir.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function conCaptura<T>(
  hacer: (
    cliente: NonNullable<Awaited<ReturnType<typeof capturaConNombre>>>["cliente"],
  ) => Promise<T>,
  refrescar = true,
): Promise<Resultado<T>> {
  const s = await capturaConNombre();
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

const limpio = (x: unknown, max: number) =>
  typeof x === "string" ? x.trim().replace(/\s+/g, " ").slice(0, max) || undefined : undefined;

/** «Ya la entregué sin imprimir»: el pendiente pasa a «recabar» sin hoja de Argus. */
export async function solicitarSinImprimirAccion(
  pendienteId: string,
  clave?: string,
): Promise<Resultado> {
  if (!UUID.test(pendienteId)) return { ok: false, error: "Pendiente desconocido." };
  return conCaptura(async (c) => {
    await solicitarSinImprimir(c, pendienteId, clave && UUID.test(clave) ? clave : undefined);
    return undefined;
  });
}

/**
 * Cierra un pendiente con «Ya está» (nota opcional), «Ya se transfundió» o, si es «Otro», con cómo
 * se cumplió (nota o foto ya ligada; la base exige al menos una).
 */
export async function cerrarPendienteAccion(
  pendienteId: string,
  nota?: string,
): Promise<Resultado> {
  if (!UUID.test(pendienteId)) return { ok: false, error: "Pendiente desconocido." };
  return conCaptura(async (c) => {
    await decidirPendiente(c, pendienteId, "hecho", limpio(nota, 300));
    return undefined;
  });
}

/** Segundo tiempo de la VPO o la VPA: la valoración ya está (apto, con recomendación o no apto). */
export async function capturarValoracionAccion(
  estanciaId: string,
  tipo: TipoValoracion,
  resultado: ResultadoValoracion,
  nota?: string,
): Promise<Resultado> {
  if (!UUID.test(estanciaId) || (tipo !== "vpo" && tipo !== "vpa"))
    return { ok: false, error: "No se entendió qué valoración." };
  if (resultado !== "apto" && resultado !== "no_apto" && resultado !== "condicionada")
    return { ok: false, error: "Elige el resultado." };
  return conCaptura(async (c) => {
    await capturarValoracion(c, estanciaId, {
      tipo,
      resultado,
      nota: limpio(nota, 300),
      clave: crypto.randomUUID(),
    });
    return undefined;
  });
}

/** Residentes activos del servicio para asignar (la guardia de ahora primero). */
export async function residentesParaAsignarAccion(): Promise<Resultado<ResidenteParaPedir[]>> {
  return conCaptura((c) => leerResidentesParaAsignar(c), false);
}

/** Asignar a un residente (o «a quien lo tome»): jefe o médico de base. */
export async function asignarPendienteAccion(
  pendienteId: string,
  para: string | null,
  clave?: string,
): Promise<Resultado<{ asignadaA: string | null }>> {
  if (!UUID.test(pendienteId) || (para !== null && !UUID.test(para)))
    return { ok: false, error: "No se entendió a quién asignar." };
  return conCaptura((c) =>
    asignarPendiente(c, pendienteId, para, clave && UUID.test(clave) ? clave : undefined),
  );
}

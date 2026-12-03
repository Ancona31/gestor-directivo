"use server";

import { refresh } from "next/cache";
import {
  asignarPendiente,
  capturarValoracion,
  corregirRecomendaciones,
  decidirPendiente,
  deshacerValoracion,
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

/**
 * Las recomendaciones se guardan como se escribieron (con sus renglones), sin recortar en silencio:
 * más de 500 letras es un error que se dice (0450).
 */
const MAX_RECOMENDACIONES = 500;
function textoEscrito(x: unknown): string | undefined {
  if (typeof x !== "string") return undefined;
  const t = x
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((r) => r.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return t || undefined;
}

/**
 * Segundo tiempo de la VPO o la VPA: la valoración ya está. «Apto» sin nota; «Apto con
 * recomendaciones» exige el texto escrito a mano (nunca un catálogo); «No apto» con motivo opcional.
 * Devuelve el id para el «Deshacer» del aviso.
 */
export async function capturarValoracionAccion(
  estanciaId: string,
  tipo: TipoValoracion,
  resultado: ResultadoValoracion,
  nota?: string,
): Promise<Resultado<{ valoracionId: string }>> {
  if (!UUID.test(estanciaId) || (tipo !== "vpo" && tipo !== "vpa"))
    return { ok: false, error: "No se entendió qué valoración." };
  if (resultado !== "apto" && resultado !== "no_apto" && resultado !== "apto_con_recomendaciones")
    return { ok: false, error: "Elige el resultado." };
  const texto = resultado === "apto" ? undefined : textoEscrito(nota);
  if (resultado === "apto_con_recomendaciones" && !texto)
    return { ok: false, error: "Escribe las recomendaciones como vienen en la nota." };
  if (texto && texto.length > MAX_RECOMENDACIONES)
    return { ok: false, error: `El texto cabe en ${MAX_RECOMENDACIONES} letras.` };
  return conCaptura(async (c) => {
    const v = await capturarValoracion(c, estanciaId, {
      tipo,
      resultado,
      nota: texto,
      clave: crypto.randomUUID(),
    });
    return { valoracionId: v.id };
  });
}

/** «Deshacer» del aviso de la valoración: 10 min, quien la capturó o el jefe (la base decide). */
export async function deshacerValoracionAccion(valoracionId: string): Promise<Resultado> {
  if (!UUID.test(valoracionId)) return { ok: false, error: "Valoración desconocida." };
  return conCaptura(async (c) => {
    await deshacerValoracion(c, valoracionId);
    return undefined;
  });
}

/** «Editar recomendaciones» (ficha): la versión anterior queda anulada, con su historia. */
export async function corregirRecomendacionesAccion(
  valoracionId: string,
  texto: string,
  clave?: string,
): Promise<Resultado> {
  if (!UUID.test(valoracionId)) return { ok: false, error: "Valoración desconocida." };
  const t = textoEscrito(texto);
  if (!t) return { ok: false, error: "Escribe las recomendaciones como vienen en la nota." };
  if (t.length > MAX_RECOMENDACIONES)
    return { ok: false, error: `El texto cabe en ${MAX_RECOMENDACIONES} letras.` };
  return conCaptura(async (c) => {
    await corregirRecomendaciones(
      c,
      valoracionId,
      t,
      clave && UUID.test(clave) ? clave : undefined,
    );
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

"use server";

import type { ClienteSupabase } from "@/lib/datos/cookies";
import { buscarCie10 } from "@/lib/datos/quirofano/cie";
import { buscarProcedimientosQuirofano } from "@/lib/datos/quirofano/procedimientos";
import * as casos from "@/lib/datos/quirofano/programar";
import { clienteServidor } from "@/lib/datos/servidor";
import type { OpcionCie } from "@/lib/dominio/quirofano/cie";
import type { EstadoMaterial } from "@/lib/dominio/quirofano/tipos";

/**
 * Acciones de «Mi servicio» de Quirófano (Q2A, 0902). Solo ponen el cliente de la sesión (cookies):
 * la validación, la llamada a la base y la traducción de sus errores viven en
 * `src/lib/datos/quirofano/programar.ts`, que cualquier otro llamador puede usar con su cliente.
 *
 * Devuelven `{ ok: true, … }` o `{ ok: false, mensaje, codigo }`. No refrescan la pantalla.
 */

export type {
  AvisoProgramar,
  CirugiaSinCodigo,
  CodigoCapturado,
  CodigoProgramar,
  DatosProgramar as DatosProgramarAccion,
  Lugar as LugarAccion,
  ResultadoProgramar,
} from "@/lib/datos/quirofano/programar";

type Resultado<T = object> = casos.ResultadoProgramar<T>;

/** Corre el caso de uso con el cliente de la sesión; si ni eso se pudo, «No se pudo». */
async function conSesion<T>(
  caso: (cliente: ClienteSupabase) => Promise<Resultado<T>>,
): Promise<Resultado<T>> {
  try {
    return await caso(await clienteServidor());
  } catch {
    return casos.NO_SE_PUDO_PROGRAMAR;
  }
}

export async function programarAccion(
  d: casos.DatosProgramar,
): Promise<Resultado<{ programacionId: string; nombre: string | null }>> {
  return conSesion((cliente) => casos.programar(cliente, d));
}

export async function moverAccion(
  programacionId: string,
  lugar: casos.Lugar,
  version?: number | null,
): Promise<Resultado<{ lote: string | null }>> {
  return conSesion((cliente) => casos.mover(cliente, programacionId, lugar, version));
}

export async function deshacerAccion(lote: string): Promise<Resultado> {
  return conSesion((cliente) => casos.deshacer(cliente, lote));
}

export async function intercambiarAccion(
  a: string,
  b: string,
): Promise<Resultado<{ lote: string | null }>> {
  return conSesion((cliente) => casos.intercambiar(cliente, a, b));
}

export async function recorrerAccion(
  programacionId: string,
  lugar: casos.Lugar,
): Promise<Resultado<{ lote: string | null }>> {
  return conSesion((cliente) => casos.recorrer(cliente, programacionId, lugar));
}

export async function desprogramarAccion(
  programacionId: string,
  motivo?: string | null,
): Promise<Resultado> {
  return conSesion((cliente) => casos.desprogramar(cliente, programacionId, motivo));
}

/** Acomodo a mano de una cola (ids en orden; vacío = volver al sugerido). */
export async function ordenarColaAccion(
  cola: "piso" | "externa",
  ids: readonly string[],
): Promise<Resultado> {
  return conSesion((cliente) => casos.ordenarCola(cliente, cola, ids));
}

/** El jefe o su suplente marca el material (de una cirugía o de un paciente de Piso sin fecha). */
export async function marcarMaterialAccion(
  objetivo: { cirugiaId: string } | { estanciaId: string },
  estado: EstadoMaterial,
): Promise<Resultado<{ estado: EstadoMaterial }>> {
  return conSesion((cliente) => casos.marcarMaterial(cliente, objetivo, estado));
}

/** El jefe o su suplente pide el material de osteosíntesis de un paciente de Piso (0980). */
export async function pedirMaterialAccion(
  estanciaId: string,
  material: string,
  clave: string,
): Promise<Resultado<{ solicitudId: string; nombre: string; estado: EstadoMaterial }>> {
  return conSesion((cliente) => casos.pedirMaterial(cliente, estanciaId, material, clave));
}

/** ¿La sesión es de quien programa (el jefe o su suplente)? `null` si no se pudo saber. */
export async function puedoProgramarAccion(): Promise<boolean | null> {
  try {
    return await casos.puedeProgramar(await clienteServidor());
  } catch {
    return null;
  }
}

/**
 * 1138: completa el código (y su complemento) de una cirugía de Piso ya programada sin él. Solo el
 * jefe o su suplente (lo comprueba la base).
 */
export async function completarCodigoAccion(
  cirugiaId: string,
  d: { operacion?: casos.CodigoCapturado | null; diagnostico?: casos.CodigoCapturado | null },
): Promise<Resultado<{ cambio: boolean }>> {
  return conSesion((cliente) => casos.completarCodigo(cliente, cirugiaId, d));
}

/** Hoja de programar (1138): el diagnóstico con la búsqueda CIE-10 de siempre. */
export async function buscarDiagnosticoAlProgramarAccion(
  texto: string,
): Promise<OpcionCie[] | null> {
  try {
    return await buscarCie10(await clienteServidor(), String(texto ?? ""));
  } catch {
    return null;
  }
}

/** Hoja de programar (1138): la operación con el buscador de procedimientos de Quirófano. */
export async function buscarOperacionAlProgramarAccion(texto: string): Promise<OpcionCie[] | null> {
  try {
    return await buscarProcedimientosQuirofano(await clienteServidor(), String(texto ?? ""));
  } catch {
    return null;
  }
}

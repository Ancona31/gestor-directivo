"use server";

import type { ClienteSupabase } from "@/lib/datos/cookies";
import * as casos from "@/lib/datos/quirofano/cierre-operaciones";
import { clienteServidor } from "@/lib/datos/servidor";
import type {
  ComoSale,
  Destino,
  ResultadoIngreso,
  datosCierre,
} from "@/lib/dominio/quirofano/cierre";

/**
 * Acciones del cierre de Quirófano (Q3B, 0941): cerrar y registrar como suspendida o cancelada.
 * Solo ponen el cliente de la sesión (cookies): la validación, la llamada a la base y la traducción
 * de sus errores viven en
 * `src/lib/datos/quirofano/cierre-operaciones.ts`. Devuelven `{ ok: true, … }` o
 * `{ ok: false, mensaje }`.
 */

export type {
  DatosNoRealizada,
  DecisionResultado,
  ResultadoCerrar,
  ResultadoCierre,
} from "@/lib/datos/quirofano/cierre-operaciones";

type Resultado<T = object> = casos.ResultadoCierre<T>;

/** Corre el caso de uso con el cliente de la sesión; si ni eso se pudo, «No se pudo guardar». */
async function conSesion<T>(
  caso: (cliente: ClienteSupabase) => Promise<Resultado<T>>,
): Promise<Resultado<T>> {
  try {
    return await caso(await clienteServidor());
  } catch {
    return casos.NO_SE_PUDO_CERRAR;
  }
}

/** Cierra una cirugía realizada (`app.fn_cerrar_cirugia`). */
export async function cerrarCirugiaAccion(
  cirugiaId: string,
  datos: ReturnType<typeof datosCierre>,
  via: "qr" | "mano",
  clave: string,
): Promise<Resultado<casos.ResultadoCerrar>> {
  return conSesion((cliente) => casos.cerrarCirugia(cliente, cirugiaId, datos, via, clave));
}

/** «Deshacer» de la suspendida que se cerró sola al operarla de urgencia (1528). */
export async function deshacerSuspendidaOperadaAccion(
  cirugiaId: string,
): Promise<Resultado<{ material: casos.MaterialQueRegresa }>> {
  return conSesion((cliente) => casos.deshacerSuspendidaOperada(cliente, cirugiaId));
}

/** A dónde fue el de consulta externa, ya cerrada, o el reintento de su ingreso (1261). */
export async function cambiarDestinoAccion(
  cirugiaId: string,
  d: casos.DatosDestino,
): Promise<Resultado<{ destino: Destino | null; ingreso: ResultadoIngreso | null }>> {
  return conSesion((cliente) => casos.cambiarDestino(cliente, cirugiaId, d));
}

/** Anula un cierre: solo jefe y suplente, con motivo (1262). */
export async function anularCierreAccion(
  cirugiaId: string,
  motivo: string,
): Promise<Resultado<{ ingresoRetirado: boolean }>> {
  return conSesion((cliente) => casos.anularCierre(cliente, cirugiaId, motivo));
}

/** «¿Cómo sale?» de una cirugía ya cerrada de un internado sin salida del operado (0964). */
export async function comoSaleAccion(
  cirugiaId: string,
  d: ComoSale,
): Promise<Resultado<casos.SalidaQueQuedo>> {
  return conSesion((cliente) => casos.comoSale(cliente, cirugiaId, d));
}

/**
 * El resultado posquirúrgico de una cirugía ya cerrada (1129): su «Estudio de imagen» (para subirle
 * las fotos) y cómo queda. Nunca deshace el cierre.
 */
export async function prepararResultadoAccion(
  cirugiaId: string,
): Promise<Resultado<{ pendienteId: string; estanciaId: string }>> {
  return conSesion((cliente) => casos.prepararResultado(cliente, cirugiaId));
}

export async function decidirResultadoAccion(
  pendienteId: string,
  decision: casos.DecisionResultado,
): Promise<Resultado<{ estado: string; nota: string | null }>> {
  return conSesion((cliente) => casos.decidirResultado(cliente, pendienteId, decision));
}

/** Registra que no se realizó: suspendida (se reprograma) o cancelada (`app.fn_suspender`). */
export async function noRealizadaAccion(
  cirugiaId: string,
  d: casos.DatosNoRealizada,
  via: "qr" | "mano",
  clave: string,
): Promise<Resultado<{ causaTexto: string }>> {
  return conSesion((cliente) => casos.noRealizada(cliente, cirugiaId, d, via, clave));
}

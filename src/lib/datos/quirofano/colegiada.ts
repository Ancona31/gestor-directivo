/**
 * Lectura del ciclo de la colegiada (Q4A, 0982), con el cliente de la sesión. La unidad la pone la
 * base (`app.unidad_quirofano()`), nunca el cliente.
 *
 *  - leerEstadoColegiada()   `app.estado_colegiada()`: fase, junta vigente, semana que cubre,
 *                            juntas, pausa, próximo ciclo y permisos efectivos de la sesión. Nulo
 *                            para quien no ve la colegiada (médico de base, residente, proveedor…).
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { esCursor } from "@/lib/en-vivo/cursor";
import { leerHuellaDeQuirofano } from "./en-vivo";
import { codigoDeSqlstate } from "@/lib/datos/errores";
import { estadoDeLaBase, type EstadoColegiada } from "@/lib/dominio/quirofano/ciclo";

/**
 * Lo mismo, para quien lo mantiene al día: con el registro de cambios encendido, el estado lleva el cursor
 * con que se leyó (pedido antes).
 */
export async function leerCicloEnVivo(cliente: ClienteSupabase): Promise<EstadoColegiada | null> {
  const hoy = new Date().toISOString().slice(0, 10);
  const cursor = await leerHuellaDeQuirofano(cliente, hoy, hoy);
  const estado = await leerEstadoColegiada(cliente);
  return estado && esCursor(cursor) ? { ...estado, cursor: cursor! } : estado;
}

export async function leerEstadoColegiada(
  cliente: ClienteSupabase,
): Promise<EstadoColegiada | null> {
  const { data, error } = await cliente.schema("app").rpc("estado_colegiada");
  if (error) {
    if (codigoDeSqlstate(error.code) === "sin_permiso") return null;
    throw new Error("No se pudo leer la colegiada.");
  }
  return estadoDeLaBase(data);
}

/**
 * Lectura del ciclo de la colegiada (Q4A, 0982), con el cliente de la sesión. La unidad la pone la
 * base (`app.unidad_quirofano()`), nunca el cliente.
 *
 *  - leerEstadoColegiada()   `app.estado_colegiada()`: fase, junta vigente, semana que cubre,
 *                            juntas, pausa, próximo ciclo y permisos efectivos de la sesión. Nulo
 *                            para quien no ve la colegiada (médico de base, residente, proveedor…).
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerCambiosAlAbrir } from "@/lib/datos/cambios";
import { codigoDeSqlstate } from "@/lib/datos/errores";
import { estadoDeLaBase, type EstadoColegiada } from "@/lib/dominio/quirofano/ciclo";

/**
 * Lo mismo, para quien lo mantiene al día: con el registro de cambios encendido (como las demás pantallas de
 * Quirófano: «quirofano» y «piso»), el estado lleva el cursor con que se leyó, pedido antes.
 */
export async function leerCicloEnVivo(cliente: ClienteSupabase): Promise<EstadoColegiada | null> {
  const abrir = await leerCambiosAlAbrir(cliente);
  const estado = await leerEstadoColegiada(cliente);
  const porCambios = ["piso", "quirofano"].every((m) => abrir?.modulos.includes(m));
  return estado && abrir && porCambios ? { ...estado, cursor: abrir.cursor } : estado;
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

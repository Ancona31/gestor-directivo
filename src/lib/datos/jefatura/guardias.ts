import { codigoDeSqlstate } from "@/lib/datos/errores";
import type { GuardiaVista, Proteccion } from "@/lib/dominio/guardado-personas";
import {
  bien,
  FECHA,
  mal,
  malPorChoque,
  mensajeDeBase,
  type Salida,
  type SesionJefe,
} from "./comun";

/**
 * Casos de uso de las guardias de residentes y su rotación (0172–0174, 0186). Cada uno es una
 * función atómica de la base (app.fn_guardia*); aquí solo se valida la forma y se traduce el
 * error. Nada se borra.
 */

function malGuardia(error: { code?: string; message: string }): Salida<never> {
  const codigo = codigoDeSqlstate(error.code);
  if (codigo === "repetido") return mal("Ya hay una guardia con ese nombre.");
  if (codigo === "restriccion") return mal("El nombre lleva de 1 a 20 caracteres.");
  if (codigo === "dato_invalido") return mal(error.message);
  return mal(mensajeDeBase(error));
}

/** Primera configuración: crea las guardias A, B, C… y arranca la rotación hoy con la primera. */
export async function iniciarGuardias(
  s: SesionJefe,
  cuantas: number,
): Promise<Salida<{ ids: string[] }>> {
  if (!Number.isInteger(cuantas) || cuantas < 2 || cuantas > 8)
    return mal("Elige de 2 a 8 guardias.");
  const nombres = Array.from({ length: cuantas }, (_, i) => String.fromCharCode(65 + i));
  const { data, error } = await s.cliente.schema("app").rpc("fn_guardias_iniciar", { nombres });
  if (error || !data) return error ? malGuardia(error) : mal("No se pudo guardar.");
  return bien({ ids: data });
}

/** Agrega una guardia: entra al final de la rotación desde mañana. */
export async function crearGuardia(s: SesionJefe, nombre: string): Promise<Salida<{ id: string }>> {
  const limpio = nombre.trim();
  if (!limpio || limpio.length > 20) return mal("El nombre lleva de 1 a 20 caracteres.");
  const { data, error } = await s.cliente
    .schema("app")
    .rpc("fn_guardia_crear", { p_nombre: limpio });
  if (error || !data) return error ? malGuardia(error) : mal("No se pudo guardar.");
  return bien({ id: data });
}

export async function renombrarGuardia(s: SesionJefe, id: string, nombre: string): Promise<Salida> {
  const limpio = nombre.trim();
  if (!limpio || limpio.length > 20) return mal("El nombre lleva de 1 a 20 caracteres.");
  const { error } = await s.cliente
    .schema("app")
    .rpc("fn_guardia_renombrar", { p_guardia: id, p_nombre: limpio });
  if (error) return malGuardia(error);
  return bien(undefined);
}

/** Desactiva (sale de la rotación desde mañana) o reactiva (vuelve al final). Nada se borra. */
export async function activarGuardia(s: SesionJefe, id: string, activa: boolean): Promise<Salida> {
  const { error } = await s.cliente
    .schema("app")
    .rpc("fn_guardia_activa", { p_guardia: id, p_activa: activa });
  if (error) return malGuardia(error);
  return bien(undefined);
}

/**
 * El ancla: «Las guardias en Argus arrancan el `desde` con orden[0]». La rotación es cíclica
 * (hacia adelante y hacia atrás) y rige desde el relevo de hoy (0186).
 */
export async function fijarRotacion(
  s: SesionJefe,
  desde: string,
  orden: string[],
): Promise<Salida<{ id: string }>> {
  if (!FECHA.test(desde)) return mal("Elige la fecha de arranque.");
  if (orden.length === 0) return mal("La rotación lleva al menos una guardia.");
  const { data, error } = await s.cliente
    .schema("app")
    .rpc("fn_fijar_rotacion", { p_desde: desde, p_orden: orden });
  if (error || !data) return error ? malGuardia(error) : mal("No se pudo guardar.");
  return bien({ id: data });
}

/** Orden nuevo de la rotación desde mañana; hoy no cambia y el ancla conserva su fecha. */
export async function ordenarRotacion(s: SesionJefe, orden: string[]): Promise<Salida> {
  if (orden.length === 0) return mal("La rotación lleva al menos una guardia.");
  const { error } = await s.cliente.schema("app").rpc("fn_ordenar_rotacion", { p_orden: orden });
  if (error) return malGuardia(error);
  return bien(undefined);
}

/** Cambia la guardia de un residente desde hoy (la anterior queda en su historia). */
export async function asignarGuardia(
  s: SesionJefe,
  residenteId: string,
  guardiaId: string,
  proteccion?: Proteccion<GuardiaVista>,
): Promise<Salida<{ id: string }>> {
  const { data, error } = await s.cliente.schema("app").rpc("fn_asignar_guardia", {
    p_residente: residenteId,
    p_guardia: guardiaId,
    p_visto: proteccion?.visto,
    p_clave: proteccion?.clave,
  });
  if (error || !data)
    return error ? (malPorChoque(error) ?? malGuardia(error)) : mal("No se pudo guardar.");
  return bien({ id: data });
}

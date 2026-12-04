/**
 * Catálogo de camas censables del servicio (0073–0074). Lo administra el jefe con su sesión
 * (`exigirJefe()`); el personal solo lee. El identificador se teclea libre ("253", "301-A"); no
 * se borra: se desactiva. Con catálogo, las camas censables y las camas libres salen de él; sin
 * catálogo, del parámetro `camas_censables` y de las camas usadas en 120 días. Una cama escrita a
 * mano (no censable o de otro servicio) se sigue aceptando al ingresar o cambiar de cama.
 */
import type { Database } from "@/tipos/bd";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { errorCenso } from "./errores";

export type Cama = Database["public"]["Tables"]["camas"]["Row"];

async function rpc<T>(
  cliente: ClienteSupabase,
  nombre: string,
  args: Record<string, unknown>,
): Promise<T> {
  const llamar = cliente.schema("app").rpc as unknown as (
    n: string,
    a: unknown,
  ) => PromiseLike<{
    data: unknown;
    error: { code?: string; message: string; hint?: string; details?: string } | null;
  }>;
  const { data, error } = await llamar.call(cliente.schema("app"), nombre, args);
  if (error) throw errorCenso(error);
  return data as T;
}

/** Todas las camas del catálogo del servicio (activas e inactivas), en su orden. */
export async function leerCamas(cliente: ClienteSupabase): Promise<Cama[]> {
  const { data, error } = await cliente
    .from("camas")
    .select("*")
    .order("orden", { ascending: true, nullsFirst: false })
    .order("identificador", { ascending: true });
  if (error) throw errorCenso(error);
  return data ?? [];
}

/** Camas libres para ofrecer (catálogo, o las usadas en 120 días si el servicio no tiene catálogo). */
export async function leerCamasLibres(
  cliente: ClienteSupabase,
  servicioId: string,
): Promise<string[]> {
  return rpc<string[]>(cliente, "camas_libres", { servicio: servicioId });
}

/** Alta de una cama (idempotente: si existía desactivada, se reactiva). Solo el jefe. */
export async function altaCama(
  cliente: ClienteSupabase,
  identificador: string,
  orden?: number,
): Promise<Cama> {
  return rpc<Cama>(
    cliente,
    "fn_alta_cama",
    orden === undefined
      ? { p_identificador: identificador }
      : { p_identificador: identificador, p_orden: orden },
  );
}

/** Alta de la lista que teclea el jefe; devuelve cuántas quedaron activas. */
export async function altaCamas(
  cliente: ClienteSupabase,
  identificadores: string[],
): Promise<number> {
  return rpc<number>(cliente, "fn_alta_camas", { p_identificadores: identificadores });
}

/** Renombrar u ordenar (no si la ocupa un paciente). */
export async function editarCama(
  cliente: ClienteSupabase,
  camaId: string,
  identificador: string,
  orden?: number,
): Promise<Cama> {
  return rpc<Cama>(
    cliente,
    "fn_editar_cama",
    orden === undefined
      ? { p_cama: camaId, p_identificador: identificador }
      : { p_cama: camaId, p_identificador: identificador, p_orden: orden },
  );
}

/** Activar o desactivar (sin delete). */
export async function activarCama(
  cliente: ClienteSupabase,
  camaId: string,
  activa: boolean,
): Promise<Cama> {
  return rpc<Cama>(cliente, "fn_activar_cama", { p_cama: camaId, p_activa: activa });
}

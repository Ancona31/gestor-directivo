/**
 * Búsquedas en los catálogos CIE de Quirófano (0880–0885), con el cliente de la sesión del
 * usuario. Un solo catálogo para toda la app: el diagnóstico usa app.buscar_diagnosticos, la misma
 * búsqueda de Piso; la operación usa app.buscar_cie9, que trae primero los procedimientos del
 * servicio de la sesión y luego la CIE-9 completa. El servicio lo pone la base, nunca el cliente.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { consultaCie, OPCIONES_A_MOSTRAR, type OpcionCie } from "@/lib/dominio/quirofano/cie";

export async function buscarCie10(cliente: ClienteSupabase, texto: string): Promise<OpcionCie[]> {
  const q = consultaCie(texto);
  if (!q) return [];
  const { data, error } = await cliente
    .schema("app")
    .rpc("buscar_diagnosticos", { texto: q, limite: OPCIONES_A_MOSTRAR });
  if (error) throw new Error("No se pudo buscar el diagnóstico.");
  return (data ?? []).map((d) => ({ codigo: d.cie10, descripcion: d.descripcion }));
}

export async function buscarCie9(cliente: ClienteSupabase, texto: string): Promise<OpcionCie[]> {
  const q = consultaCie(texto);
  if (!q) return [];
  const { data, error } = await cliente
    .schema("app")
    .rpc("buscar_cie9", { texto: q, limite: OPCIONES_A_MOSTRAR });
  if (error) throw new Error("No se pudo buscar la operación.");
  return (data ?? []).map((d) => ({
    codigo: d.codigo,
    descripcion: d.descripcion,
    delServicio: d.del_servicio,
    procedimientoId: d.procedimiento_id,
  }));
}

/**
 * Orden de la cola de un servicio en la mesa: urgente o pediátrico primero, luego lo que el
 * moderador adelantó, luego quien más ha esperado y, a igual espera, lo que se subió antes.
 */
import type { ItemCola } from "./tipos";

export function ordenarCola(items: ItemCola[]): ItemCola[] {
  return [...items].sort(
    (a, b) =>
      Number(b.urgente || b.pediatrico) - Number(a.urgente || a.pediatrico) ||
      Number(b.adelantada) - Number(a.adelantada) ||
      b.esperaDias - a.esperaDias ||
      a.subidaEn.localeCompare(b.subidaEn) ||
      a.ref.id.localeCompare(b.ref.id),
  );
}

/** La duración que se usará al apartar: la guardada o la sugerida. */
export const duracionDe = (i: ItemCola): number => i.duracionMin ?? i.duracionSugeridaMin;

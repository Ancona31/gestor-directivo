/**
 * Orden de la cola de un servicio en la mesa: urgente o pediátrico primero, luego lo que el
 * moderador adelantó, luego quien más ha esperado y, a igual espera, lo que se subió antes.
 */
import { fechaCorta } from "../dia";
import type { ItemCola, Suspendida } from "./tipos";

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

/** Una de la cola por su cirugía (`?programar=`). */
export const deLaCola = (cola: readonly ItemCola[], id: string): ItemCola | undefined =>
  cola.find((i) => i.ref.id.toLowerCase() === id.toLowerCase());
/** Se llegó a programarla y ya no está: le dieron lugar, o ya no se puede. */
export const YA_NO_ESTA = "Esa cirugía ya no está por programar";

/** «Suspendida mié 24 dic · Material · falta de insumos · Falta: …»: con lo que se sepa. */
export const textoDeSuspendida = (s: Suspendida): string =>
  [
    s.fecha ? `Suspendida ${fechaCorta(s.fecha)}` : "Suspendida",
    s.causa,
    s.falta ? `Falta: ${s.falta}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

/** La duración que se usará al apartar: la guardada o la sugerida. */
export const duracionDe = (i: ItemCola): number => i.duracionMin ?? i.duracionSugeridaMin;

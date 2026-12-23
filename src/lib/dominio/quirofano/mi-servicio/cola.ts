/**
 * El orden de la cola «Por programar» (quirofano-servicio.md §3), puro:
 *  - Piso, sugerido: cadera con reloj (más horas primero) → mayor estancia → niños (< 15) y adultos
 *    mayores (≥ 65); los detenidos, al final. Externa: el sugerido ya viene de la base.
 *  - Acomodo a mano (`cola_orden`): primero los acomodados, en su orden; los recién llegados después.
 */
import type { ColaMs, ItemColaMs } from "./tipos";

/** Las colas que se acomodan a mano (las suspendidas van por fecha). */
export type ColaAcomodable = "piso" | "externa";

const vulnerable = (edad: number | null) => edad !== null && (edad < 15 || edad >= 65);

export function compararPisoSugerido(a: ItemColaMs, b: ItemColaMs): number {
  return (
    Number(!!a.detenido) - Number(!!b.detenido) ||
    (b.relojHoras ?? 0) - (a.relojHoras ?? 0) ||
    (b.diasEstancia ?? 0) - (a.diasEstancia ?? 0) ||
    Number(vulnerable(b.paciente.edad)) - Number(vulnerable(a.paciente.edad)) ||
    (a.ref.id < b.ref.id ? -1 : a.ref.id > b.ref.id ? 1 : 0)
  );
}

/** Aplica el acomodo a mano guardado sobre el orden sugerido. */
export function conAcomodo(lista: readonly ItemColaMs[]): ItemColaMs[] {
  return [
    ...lista.filter((i) => i.posicion !== null).sort((a, b) => a.posicion! - b.posicion!),
    ...lista.filter((i) => i.posicion === null),
  ];
}

/** ¿El jefe acomodó esta cola a mano? */
export const aMano = (lista: readonly ItemColaMs[]) => lista.some((i) => i.posicion !== null);

/** Mueve un elemento antes (o después) de otro. */
export function reacomodar(
  ids: readonly string[],
  id: string,
  referencia: string,
  despues: boolean,
): string[] {
  const sin = ids.filter((x) => x !== id);
  const i = sin.indexOf(referencia);
  if (id === referencia || i < 0) return [...ids];
  sin.splice(despues ? i + 1 : i, 0, id);
  return sin;
}

/** La cola como queda al acomodarla (mientras responde la base). */
export function colaAcomodada(
  cola: ColaMs,
  pestana: ColaAcomodable,
  ids: readonly string[],
): ColaMs {
  const lugar = new Map(ids.map((id, k) => [id, k + 1]));
  return {
    ...cola,
    [pestana]: conAcomodo(
      cola[pestana].map((i) => ({ ...i, posicion: lugar.get(i.ref.id) ?? null })),
    ),
  };
}

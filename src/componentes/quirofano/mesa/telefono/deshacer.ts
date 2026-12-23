/**
 * «Deshacer» de la mesa en el teléfono: una pila corta en la pantalla (no en la base). Deshacer es la
 * operación contraria por el mismo camino de siempre (mover, liberar, apartar, cambiar el tiempo), así
 * que la base vuelve a revisar todo. Lo que quedó «por autorizar» no entra a la pila: lo decide el
 * moderador.
 */
import type { CirugiaMesa, RefCirugia, Turno } from "@/lib/dominio/quirofano/mesa/tipos";

export interface LugarTel {
  salaId: string;
  fecha: string;
  turno: Turno;
  espacio: number;
  completo: boolean;
}

export type PasoMesa =
  | { tipo: "apartar"; programacionId: string; hacia: LugarTel }
  | {
      tipo: "liberar";
      programacionId: string;
      ref: RefCirugia;
      desde: LugarTel;
      duracionMin: number;
    }
  | { tipo: "mover"; programacionId: string; desde: LugarTel; hacia: LugarTel }
  | { tipo: "duracion"; programacionId: string; antes: number; despues: number };

export const MAX_PASOS = 10;

export const apilarPaso = (pila: readonly PasoMesa[], paso: PasoMesa): PasoMesa[] =>
  [...pila, paso].slice(-MAX_PASOS);

/** El lugar que ocupa una cirugía de la mesa (null: sin turno). */
export function lugarDe(
  c: Pick<CirugiaMesa, "salaId" | "fecha" | "turno" | "espacio" | "turnoCompleto">,
): LugarTel | null {
  if (!c.turno) return null;
  return {
    salaId: c.salaId,
    fecha: c.fecha,
    turno: c.turno,
    espacio: c.espacio ?? 1,
    completo: c.turnoCompleto,
  };
}

export const mismoLugar = (a: LugarTel | null, b: LugarTel | null): boolean =>
  !!a &&
  !!b &&
  a.salaId === b.salaId &&
  a.fecha === b.fecha &&
  a.turno === b.turno &&
  a.completo === b.completo &&
  (a.completo || a.espacio === b.espacio);

/**
 * ¿Se puede deshacer todavía? Solo si la cirugía sigue como la dejó ese paso: si alguien más la movió,
 * la liberó o le cambió el tiempo, deshacer pisaría lo suyo. `actual`: la cirugía tal como está en la
 * mesa (null: ya no tiene lugar).
 */
export function sigueComoQuedo(paso: PasoMesa, actual: CirugiaMesa | null): boolean {
  switch (paso.tipo) {
    case "liberar":
      return actual === null;
    case "duracion":
      return !!actual && !actual.porAutorizar && actual.duracionMin === paso.despues;
    default:
      return !!actual && !actual.porAutorizar && mismoLugar(lugarDe(actual), paso.hacia);
  }
}

/** Volver a apartar lo liberado crea otra programación: los pasos anteriores pasan a la nueva. */
export const cambiarId = (pila: readonly PasoMesa[], viejo: string, nuevo: string): PasoMesa[] =>
  pila.map((p) => (p.programacionId === viejo ? { ...p, programacionId: nuevo } : p));

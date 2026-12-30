/**
 * «Deshacer» regresa a lo que ESE guardado reemplazó (`antes`, lo dice la base) y manda como visto cómo quedó (`quedo`).
 *
 * «Deshacer» de la mesa en el teléfono: una pila corta en la pantalla (no en la base). Deshacer es la
 * operación contraria por el mismo camino de siempre (mover, liberar, apartar, cambiar el tiempo), así
 * que la base vuelve a revisar todo. Lo que quedó «por autorizar» no entra a la pila: lo decide el
 * moderador.
 */
import {
  lugarPantalla,
  vistoAlDeshacer,
  type Antes,
  type Reemplazo,
} from "@/lib/dominio/quirofano/lugar";
import type { CirugiaMesa, RefCirugia, Turno } from "@/lib/dominio/quirofano/mesa/tipos";

export interface LugarTel {
  salaId: string;
  fecha: string;
  turno: Turno;
  espacio: number;
  completo: boolean;
}

/** Lo que contestó la base (1453). `protegido`: ella compara si otra persona ya la cambió. */
interface Contestado {
  quedo?: Reemplazo["quedo"];
  antes?: Antes | null;
  protegido?: boolean;
  /** El paciente como se nombra en la mesa. */
  nombre?: string;
}

export type PasoMesa = Contestado &
  (
    | { tipo: "apartar"; programacionId: string; hacia: LugarTel }
    | {
        tipo: "liberar";
        programacionId: string;
        ref: RefCirugia;
        desde: LugarTel;
        duracionMin: number;
      }
    | { tipo: "mover"; programacionId: string; desde: LugarTel; hacia: LugarTel }
    | { tipo: "duracion"; programacionId: string; tenia: number; despues: number }
  );

export const MAX_PASOS = 10;

export const apilarPaso = (pila: readonly PasoMesa[], paso: PasoMesa): PasoMesa[] =>
  [...pila, paso].slice(-MAX_PASOS);

/** Una recién apartada para hoy se deshace solo mientras sale su aviso (1489). */
export const pasosMesaQueSePueden = (pila: PasoMesa[], hoy: string, conAviso: boolean) =>
  conAviso ? pila : pila.filter((p) => p.tipo !== "apartar" || p.hacia.fecha > hoy);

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

/**
 * El paso con lo que contestó la base: lo que ese guardado reemplazó (que puede no ser lo que se veía) y cómo quedó. null
 * si ya estaba así: no hay nada que deshacer.
 */
export function completarPasoMesa(paso: PasoMesa, r: Reemplazo): PasoMesa | null {
  if (!r.cambio) return null;
  const c: Contestado = {
    quedo: r.quedo,
    antes: r.antes,
    protegido: r.protegido,
    nombre: paso.nombre,
  };
  const tenia = lugarPantalla(r.antes?.lugar);
  switch (paso.tipo) {
    case "apartar":
      // Se puso encima de donde otra persona ya la tenía: deshacer la regresa ahí, no a la cola.
      return tenia
        ? {
            tipo: "mover",
            programacionId: paso.programacionId,
            desde: tenia,
            hacia: paso.hacia,
            ...c,
          }
        : { ...paso, ...c };
    case "liberar":
      return {
        ...paso,
        ...c,
        desde: tenia ?? paso.desde,
        duracionMin: r.antes?.tiempo ?? paso.duracionMin,
      };
    case "mover":
      return { ...paso, ...c, desde: tenia ?? paso.desde };
    case "duracion":
      return { ...paso, ...c, tenia: r.antes?.tiempo ?? paso.tenia };
  }
}

/** Cómo la dejó ese paso. */
export const vistoDePaso = (p: PasoMesa & { hacia: LugarTel }) => vistoAlDeshacer(p.quedo, p.hacia);

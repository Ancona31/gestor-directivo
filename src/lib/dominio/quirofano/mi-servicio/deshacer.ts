/**
 * «Deshacer» de Mi servicio (§6, supuesto 12): una pila de hasta 10 pasos en la pestaña (no en la
 * base); deshacer = la operación inversa por RPC. Si el lugar anterior ya se ocupó, la base lo dice
 * («Ya no se puede deshacer: ese lugar se ocupó»).
 */
import type { Turno } from "../mesa/tipos";
import type { LugarMs } from "./tipos";

export type RefMs = { tipo: "estancia" | "cirugia"; id: string };

export type PasoDeshacer =
  | { tipo: "programar"; programacionId: string; ref: RefMs; lugar: LugarMs; duracionMin: number }
  | {
      tipo: "desprogramar";
      programacionId: string;
      ref: RefMs;
      lugar: LugarMs;
      duracionMin: number;
    }
  | { tipo: "mover"; programacionId: string; desde: LugarMs; hacia: LugarMs }
  | {
      tipo: "ordenar";
      salaId: string;
      fecha: string;
      turno: Turno;
      antes: string[];
      despues: string[];
    }
  | {
      tipo: "prestar";
      prestamoId: string;
      salaId: string;
      fecha: string;
      turno: Turno;
      espacio: number;
      completo: boolean;
    }
  | {
      tipo: "recuperar";
      prestamoId: string;
      salaId: string;
      fecha: string;
      turno: Turno;
      espacio: number;
      completo: boolean;
    };

/** La operación que deshace un paso (lo que se manda a la capa de datos). */
export type OperacionMs =
  | { op: "desprogramar"; programacionId: string }
  | { op: "programar"; ref: RefMs; lugar: LugarMs; duracionMin: number }
  | { op: "mover"; programacionId: string; lugar: LugarMs }
  | { op: "ordenarTurno"; salaId: string; fecha: string; turno: Turno; orden: string[] }
  | { op: "recuperar"; prestamoId: string }
  | {
      op: "prestar";
      salaId: string;
      fecha: string;
      turno: Turno;
      espacio: number;
      completo: boolean;
    };

export function inverso(paso: PasoDeshacer): OperacionMs {
  switch (paso.tipo) {
    case "programar":
      return { op: "desprogramar", programacionId: paso.programacionId };
    case "desprogramar":
      return { op: "programar", ref: paso.ref, lugar: paso.lugar, duracionMin: paso.duracionMin };
    case "mover":
      return { op: "mover", programacionId: paso.programacionId, lugar: paso.desde };
    case "ordenar":
      return {
        op: "ordenarTurno",
        salaId: paso.salaId,
        fecha: paso.fecha,
        turno: paso.turno,
        orden: paso.antes,
      };
    case "prestar":
      return { op: "recuperar", prestamoId: paso.prestamoId };
    case "recuperar":
      return {
        op: "prestar",
        salaId: paso.salaId,
        fecha: paso.fecha,
        turno: paso.turno,
        espacio: paso.espacio,
        completo: paso.completo,
      };
  }
}

export const MAX_DESHACER = 10;

/** Agrega un paso a la pila (los más viejos salen al pasar de 10). */
export function apilar(pila: readonly PasoDeshacer[], paso: PasoDeshacer): PasoDeshacer[] {
  return [...pila, paso].slice(-MAX_DESHACER);
}

/**
 * Deshacer crea filas nuevas (volver a programar o volver a prestar): los pasos anteriores de la pila
 * que hablaban de la fila vieja pasan a la nueva, para poder seguir deshaciendo.
 */
export function cambiarIdEnPila(
  pila: readonly PasoDeshacer[],
  viejo: string,
  nuevo: string,
): PasoDeshacer[] {
  const id = (x: string) => (x === viejo ? nuevo : x);
  return pila.map((p) =>
    p.tipo === "ordenar"
      ? { ...p, antes: p.antes.map(id), despues: p.despues.map(id) }
      : p.tipo === "prestar" || p.tipo === "recuperar"
        ? { ...p, prestamoId: id(p.prestamoId) }
        : { ...p, programacionId: id(p.programacionId) },
  );
}

/** Al deshacer «Desprogramar» o «Recuperar», la base crea otra fila: el id viejo y el nuevo. */
export function idCreado(
  paso: PasoDeshacer,
  resultado: object,
): { viejo: string; nuevo: string } | null {
  const r = resultado as { prestamoId?: unknown; programacionId?: unknown };
  if (paso.tipo === "desprogramar" && typeof r.programacionId === "string")
    return { viejo: paso.programacionId, nuevo: r.programacionId };
  if (paso.tipo === "recuperar" && typeof r.prestamoId === "string")
    return { viejo: paso.prestamoId, nuevo: r.prestamoId };
  return null;
}

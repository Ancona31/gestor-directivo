/**
 * «Deshacer» regresa a lo que ESE guardado reemplazó (`antes`, lo dice la base) y manda como visto cómo quedó
 * (`quedo`): si otra persona ya lo cambió, la base no lo pisa.
 *
 * «Deshacer» de Mi servicio (§6, supuesto 12): una pila de hasta 10 pasos en la pestaña (no en la
 * base); deshacer = la operación inversa por RPC. Si el lugar anterior ya se ocupó, la base lo dice
 * («Ya no se puede deshacer: ese lugar se ocupó»).
 */
import type { Turno } from "../mesa/tipos";
import type { Visto } from "@/lib/dominio/guardado";
import {
  EN_LA_COLA,
  lugarPantalla,
  vistoAlDeshacer,
  type Antes,
  type LugarVisto,
  type QuedoAsi,
} from "../lugar";
import type { LugarMs } from "./tipos";

export type RefMs = { tipo: "estancia" | "cirugia"; id: string };

/** Como lo contesta la base al ordenar un turno. */
export interface EspacioAntes {
  id: string;
  espacio: number;
  hora_fija?: string;
}

export type PasoDeshacer =
  | {
      tipo: "programar";
      programacionId: string;
      ref: RefMs;
      lugar: LugarMs;
      duracionMin: number;
      quedo?: QuedoAsi | null;
      antes?: Antes | null;
    }
  | {
      tipo: "desprogramar";
      programacionId: string;
      ref: RefMs;
      lugar: LugarMs;
      duracionMin: number;
      /** 1455: volvió a suspendida; regresarla a su lugar es reprogramarla (`ref`, su cirugía). */
      suspendida?: boolean;
      antes?: Antes | null;
    }
  | {
      tipo: "mover";
      programacionId: string;
      desde: LugarMs;
      hacia: LugarMs;
      quedo?: QuedoAsi | null;
      antes?: Antes | null;
    }
  | {
      tipo: "ordenar";
      salaId: string;
      fecha: string;
      turno: Turno;
      antes: string[];
      despues: string[];
      /** El espacio (y la hora fija) que tenía cada una. */
      espacios?: EspacioAntes[] | null;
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

/** Lo que se veía al mandarla; al deshacer, además, lo que ese guardado había reemplazado. */
interface DelLugar {
  visto?: Visto<LugarVisto>;
  deshacer?: Antes | null;
}

/** La operación que deshace un paso (lo que se manda a la capa de datos). */
export type OperacionMs =
  | ({ op: "desprogramar"; programacionId: string } & DelLugar)
  | ({
      op: "programar";
      ref: RefMs;
      lugar: LugarMs;
      duracionMin: number;
      suspendida?: boolean;
    } & DelLugar)
  | ({ op: "mover"; programacionId: string; lugar: LugarMs } & DelLugar)
  | {
      op: "ordenarTurno";
      salaId: string;
      fecha: string;
      turno: Turno;
      orden: string[];
      /** El orden que se veía. */
      visto?: string[];
      espacios?: EspacioAntes[] | null;
    }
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
      return {
        op: "desprogramar",
        programacionId: paso.programacionId,
        visto: vistoAlDeshacer(paso.quedo, paso.lugar),
        deshacer: paso.antes,
      };
    case "desprogramar":
      return {
        op: "programar",
        ref: paso.ref,
        lugar: paso.lugar,
        duracionMin: paso.duracionMin,
        suspendida: paso.suspendida,
        visto: EN_LA_COLA,
        deshacer: paso.antes,
      };
    case "mover":
      return {
        op: "mover",
        programacionId: paso.programacionId,
        lugar: paso.desde,
        visto: vistoAlDeshacer(paso.quedo, paso.hacia),
        deshacer: paso.antes,
      };
    case "ordenar":
      return {
        op: "ordenarTurno",
        salaId: paso.salaId,
        fecha: paso.fecha,
        turno: paso.turno,
        orden: paso.antes,
        visto: paso.despues,
        espacios: paso.espacios,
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
 * Una recién programada para hoy se deshace solo mientras sale su aviso (1489): sin él, ese paso ya no
 * se ofrece.
 */
export function pasosQueSePueden(
  pila: PasoDeshacer[],
  hoy: string,
  conAviso: boolean,
): PasoDeshacer[] {
  return conAviso ? pila : pila.filter((p) => p.tipo !== "programar" || p.lugar.fecha > hoy);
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
      ? {
          ...p,
          antes: p.antes.map(id),
          despues: p.despues.map(id),
          espacios: p.espacios?.map((e) => ({ ...e, id: id(e.id) })),
        }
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

/** Lo que contestó la base al guardar (`leerReemplazo` y, al ordenar, el orden que había). */
interface Contestado {
  reemplazo?: { cambio: boolean; antes: Antes | null; quedo: QuedoAsi | null };
  espacios?: EspacioAntes[] | null;
  turno?: { programacionId: string }[];
  prestamoId?: unknown;
  programacionId?: unknown;
  cambio?: boolean;
  /** Al quitarle la fecha, volvió a suspendida (y su cirugía). */
  suspendida?: boolean;
  cirugiaId?: string | null;
}

/**
 * El paso con lo que contestó la base: el id que acaba de crear, lo que ese guardado reemplazó (que puede no ser lo que
 * se veía) y cómo quedó. null si ya estaba así: no hay nada que deshacer.
 */
export function completarPaso(paso: PasoDeshacer, resultado: object): PasoDeshacer | null {
  const r = resultado as Contestado;
  if (r.cambio === false || r.reemplazo?.cambio === false) return null;
  const { antes = null, quedo = null } = r.reemplazo ?? {};
  const id = typeof r.programacionId === "string" ? r.programacionId : "";
  const tenia = lugarPantalla(antes?.lugar);
  switch (paso.tipo) {
    case "prestar":
      return !paso.prestamoId && typeof r.prestamoId === "string"
        ? { ...paso, prestamoId: r.prestamoId }
        : paso;
    case "recuperar":
      return paso;
    case "programar": {
      const programacionId = paso.programacionId || id;
      // Se puso encima de donde otra persona ya la tenía: deshacer la regresa ahí, no a la cola.
      return tenia
        ? { tipo: "mover", programacionId, desde: tenia, hacia: paso.lugar, quedo, antes }
        : { ...paso, programacionId, quedo, antes };
    }
    case "desprogramar":
      return {
        ...paso,
        programacionId: paso.programacionId || id,
        ...(r.suspendida && r.cirugiaId
          ? { suspendida: true, ref: { tipo: "cirugia", id: r.cirugiaId } }
          : {}),
        lugar: tenia ?? paso.lugar,
        duracionMin: antes?.tiempo ?? paso.duracionMin,
        antes,
      };
    case "mover":
      return { ...paso, desde: tenia ?? paso.desde, quedo, antes };
    case "ordenar":
      return {
        ...paso,
        antes: r.espacios?.map((e) => e.id) ?? paso.antes,
        despues: r.turno?.length ? r.turno.map((t) => t.programacionId) : paso.despues,
        espacios: r.espacios,
      };
  }
}

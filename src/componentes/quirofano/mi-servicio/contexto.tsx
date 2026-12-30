"use client";

/**
 * Contexto de «Mi servicio» por bloques (contrato S0 → dueño S1): lo que comparten la barra, las
 * vistas, la cola, la ficha y el arrastre. Lo llena `MiServicio` (escritorio); el teléfono (S3) puede
 * montar el mismo proveedor.
 */
import { createContext, useContext } from "react";
import type { OperacionMs, PasoDeshacer } from "@/lib/dominio/quirofano/mi-servicio/deshacer";
import type { Destino } from "@/lib/dominio/quirofano/mi-servicio/destinos";
import type {
  CirugiaMs,
  ColaMs,
  ItemColaMs,
  LecturaMiServicio,
  LugarMs,
  ResultadoMs,
  TurnoMs,
} from "@/lib/dominio/quirofano/mi-servicio/tipos";
import type { CargaMiServicio, VistaMs } from "@/lib/datos/quirofano/mi-servicio/carga";
import type { OrigenArrastreMs } from "./arrastre/useArrastreMs";

/**
 * Lo que se está colocando por toques: una de la cola (con su tiempo de sala y si va como turno
 * completo) o una ya programada que se mueve («Mover» de la ficha).
 */
export type TomadaMs =
  | { tipo?: "cola"; item: ItemColaMs; duracionMin: number; completo: boolean }
  | { tipo: "mover"; cirugia: CirugiaMs; duracionMin: number; completo: boolean };

/** Lo que se abre encima del tablero. */
export type HojaMs =
  | { tipo: "elegir"; turno: TurnoMs; lugar: LugarMs }
  | { tipo: "ficha"; programacionId: string }
  | { tipo: "prestado"; prestamoId: string }
  | { tipo: "leyenda" };

export interface OpcionesEjecutarMs {
  /** El paso para «Deshacer» (la pila de la pestaña, hasta 10). */
  deshacer?: PasoDeshacer;
  /** Texto del aviso al salir bien (además de los avisos de la base). */
  exito?: string;
  /** Es un «Deshacer» de este paso: no se apila (y regresa a la pila si no quedó). */
  deshaciendo?: PasoDeshacer;
  /** «Revisar» tras perder la respuesta: no vuelve a mandar nada, solo mira si quedó. */
  soloRevisar?: boolean;
}

/**
 * Lo que se manda a la base: las operaciones de `deshacer.ts` y lo que solo pide la pantalla (programar
 * con el código que faltaba, reprogramar una suspendida, cambiar el tiempo de sala).
 */
export type OpMs =
  | (Extract<OperacionMs, { op: "programar" }> & {
      /** La de la cola (para pedir el código o la confirmación de Piso en el mismo paso). */
      item?: ItemColaMs;
      sinProtocolo?: boolean;
      festivoOk?: boolean;
      codigos?: import("@/lib/datos/quirofano/mi-servicio/operaciones").CodigosMs;
    })
  | (Extract<OperacionMs, { op: "mover" }> & { version?: number; festivoOk?: boolean })
  | (Extract<OperacionMs, { op: "ordenarTurno" }> & {
      arrastrada?: string;
      versiones?: Record<string, number>;
    })
  | (Extract<OperacionMs, { op: "desprogramar" }> & { version?: number })
  | Extract<OperacionMs, { op: "recuperar" | "prestar" }>
  | {
      op: "duracion";
      programacionId: string;
      version?: number;
      duracionMin: number;
      /** El tiempo que se veía; sin él, el de la lectura. */
      visto?: number;
    };

export interface ContextoMiServicio {
  lectura: LecturaMiServicio | null;
  cola: ColaMs;
  carga: CargaMiServicio;
  vista: VistaMs;
  /** El día de la vista Día. */
  dia: string;
  hoy: string;
  zona: string;
  /** Los turnos de la semana por «sala|fecha|turno». */
  turnos: Map<string, TurnoMs>;
  /** Jefe o suplente (programa); médicos de base y residentes ven. */
  puede: boolean;
  /** Una copia guardada (1470): se ve igual, sin nada que tocar. */
  copia?: boolean;
  tomada: TomadaMs | null;
  hoja: HojaMs | null;
  pilaDeshacer: PasoDeshacer[];
  ocupado: boolean;
  /** Hay una cirugía pintada en su lugar que la base no ha confirmado: no se imprime. */
  guardando: boolean;
  /** Destinos de lo tomado o arrastrado («sala|fecha|turno|espacio» → válido o el motivo). */
  destinos: Map<string, Destino> | null;
  /** Destinos «turno completo» (clave con el espacio 1) de lo tomado o arrastrado. */
  destinosCompleto: Map<string, Destino> | null;
  /** Lo que se arrastra ahora (null si nada). */
  arrastrando: OrigenArrastreMs | null;
  tomar: (t: TomadaMs | null) => void;
  abrir: (h: HojaMs | null) => void;
  ejecutar: (op: OpMs, opciones?: OpcionesEjecutarMs) => Promise<ResultadoMs<object>>;
  deshacerUltimo: () => Promise<void>;
  avisar: (texto: string, deshacer?: boolean) => void;
  refrescar: () => void;
  irADia: (fecha: string) => void;
  irAVista: (v: VistaMs, fecha?: string) => void;
  /** Tocar un «+»: con algo tomado, lo pone ahí; si no, abre «Elige la cirugía». */
  tocarLibre: (t: TurnoMs, espacio: number) => void;
  /** Tocar la pastilla «Turno completo» de un turno vacío con algo tomado. */
  tocarCompleto: (t: TurnoMs) => void;
  cirugiaDe: (programacionId: string) => CirugiaMs | null;
}

export const ContextoMs = createContext<ContextoMiServicio | null>(null);

export function useMiServicio(): ContextoMiServicio {
  const c = useContext(ContextoMs);
  if (!c) throw new Error("useMiServicio fuera de <MiServicio>");
  return c;
}

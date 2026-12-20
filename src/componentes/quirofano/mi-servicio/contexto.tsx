"use client";

/**
 * Contexto de «Mi servicio» por bloques (contrato S0 → dueño S1): lo que comparten la barra, las
 * vistas, la cola, la ficha y el arrastre. S0 deja la forma; S1 lo llena (proveedor y estado).
 */
import { createContext, useContext } from "react";
import type { OperacionMs, PasoDeshacer } from "@/lib/dominio/quirofano/mi-servicio/deshacer";
import type {
  ColaMs,
  ItemColaMs,
  LecturaMiServicio,
  LugarMs,
  ResultadoMs,
  TurnoMs,
} from "@/lib/dominio/quirofano/mi-servicio/tipos";

/** La cirugía tomada de la cola (con su tiempo de sala y si va como turno completo). */
export interface TomadaMs {
  item: ItemColaMs;
  duracionMin: number;
  completo: boolean;
}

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
}

export interface ContextoMiServicio {
  lectura: LecturaMiServicio | null;
  cola: ColaMs;
  tomada: TomadaMs | null;
  hoja: HojaMs | null;
  pilaDeshacer: PasoDeshacer[];
  tomar: (t: TomadaMs | null) => void;
  abrir: (h: HojaMs | null) => void;
  ejecutar: (op: OperacionMs, opciones?: OpcionesEjecutarMs) => Promise<ResultadoMs<object>>;
  deshacerUltimo: () => Promise<void>;
  avisar: (texto: string) => void;
}

export const ContextoMs = createContext<ContextoMiServicio | null>(null);

export function useMiServicio(): ContextoMiServicio {
  const c = useContext(ContextoMs);
  if (!c) throw new Error("useMiServicio fuera de <MiServicio>");
  return c;
}

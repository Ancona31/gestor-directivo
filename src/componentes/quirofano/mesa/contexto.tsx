"use client";

import type { Choque } from "@/lib/dominio/guardado";
import type { LugaresMesa } from "./useLugaresMesa";
import { createContext, useContext, type ReactNode } from "react";
import type { Propuesta } from "@/lib/dominio/quirofano/mesa/acomodo";
import type {
  BandejaMesa,
  CirugiaMesa,
  ItemCola,
  LecturaMesa,
  ResultadoMesa,
  SalaMesa,
  ServicioMesa,
  TurnoMesa,
} from "@/lib/dominio/quirofano/mesa/tipos";
import type { LecturaCirugias } from "@/lib/dominio/quirofano/mesa/cirugias";
import type { ClavesDeEnvio } from "./claves";
import type { Tomada } from "./util";

/** Cómo va el panel de las colas: fijo a la izquierda, tira angosta con cajón, u hoja desde abajo. */
export type ModoPanel = "fijo" | "tira" | "hoja";

export type PropuestaMesa = Propuesta & { servicioHospitalId: string };

/** Lo que se abre encima de la mesa. */
export type HojaMesa =
  | { tipo: "cola"; turno: TurnoMesa; espacio: number; extra: boolean }
  | { tipo: "cambiar"; cirugia: CirugiaMesa }
  | { tipo: "ficha"; programacionId: string }
  | { tipo: "detalle"; item: ItemCola }
  /** 1185: el código que le falta antes de tomarla para apartar. */
  | { tipo: "codigo"; item: ItemCola }
  | { tipo: "pedir"; cirugia: CirugiaMesa }
  | { tipo: "compromiso"; cirugia: CirugiaMesa }
  | { tipo: "leyenda" };

export interface OpcionesEjecutar {
  /** Texto del aviso al salir bien (además de los avisos de la base). */
  exito?: string;
  /** El moderador confirma «Terminaría a las HH:MM»: se vuelve a llamar con `forzar`. */
  conForzar?: (forzar: boolean) => Promise<ResultadoMesa<object> | null>;
  /** Dónde decir el rechazo, si hay una ficha encima: el aviso de la mesa quedaría detrás. */
  alFallar?: (mensaje: string) => void;
  /** Otra persona ya la cambió y no se guardó (`dejo`: tocó «Dejar el de ahora»). */
  alChocar?: (choque: Choque, dejo: boolean) => void;
}

export interface ContextoMesa {
  lectura: LecturaMesa;
  cola: ItemCola[];
  bandeja: BandejaMesa;
  /** «Todas las cirugías» de esta misma lectura, que vienen detrás de la mesa (`carga.ts`). */
  cirugias?: Promise<LecturaCirugias | null> | null;
  hoy: string;
  zona: string | null;
  servicios: Map<string, ServicioMesa>;
  salas: Map<string, SalaMesa>;
  /** Los turnos de la semana por `sala|fecha|turno`, con el borrador del moderador encima. */
  turnos: Map<string, TurnoMesa>;
  /** «Proponer espacios» sin enviar: `sala|fecha|turno` → espacio → propuesta. */
  borrador: Map<string, Map<number, PropuestaMesa>>;
  /** Lo que se está colocando: tomada para tocar un «+», o la que se arrastra. */
  tomada: Tomada | null;
  /** La que se soltó en otro lugar y espera a que la mesa se vuelva a leer. */
  moviendo: string | null;
  /** Servicio resaltado (Equilibrio): lo demás se atenúa. */
  resaltar: string | null;
  moderador: boolean;
  /** Una copia guardada (1470): se ve igual, sin nada que tocar ni contar los libres. */
  copia?: boolean;
  /** Moderador: el servicio en turno del acomodo. */
  servicioEnTurno: string | null;
  ocupado: boolean;
  irADia(fecha: string): void;
  irASemana(lunes: string): void;
  resaltarServicio(sh: string | null): void;
  ponerEnTurno(sh: string): void;
  /** «Proponer espacios» del servicio: deja el borrador en la mesa. */
  proponer(sh: string): void;
  descartarBorrador(): void;
  borradorServicio: string | null;
  tocarEspacio(t: TurnoMesa, espacio: number, extra: boolean): void;
  abrirFicha(c: CirugiaMesa): void;
  abrir(h: HojaMesa | null): void;
  tomar(x: Tomada | null): void;
  avisar(texto: string): void;
  /** Volver a leer la mesa (lo que cambió fuera de `ejecutar`: requisitos, compromisos…). */
  refrescar(): void;
  ejecutar(
    f: () => Promise<ResultadoMesa<object> | null>,
    opciones?: OpcionesEjecutar,
  ): Promise<boolean>;
  /** Apartar, mover, regresar a la cola y tiempo, sin pisar lo de otra persona. */
  lugares: LugaresMesa;
  /** La clave de cada envío: la misma al reintentar mientras no se conozca el resultado. */
  claves: ClavesDeEnvio;
  /** Cómo va el panel de la izquierda (escritorio). */
  modoPanel: ModoPanel;
  /** Fijar, plegar o cerrar el panel: van en el encabezado de cada panel. */
  controlesPanel?: ReactNode;
}

export const Contexto = createContext<ContextoMesa | null>(null);

export function useMesa(): ContextoMesa {
  const c = useContext(Contexto);
  if (!c) throw new Error("useMesa fuera de la mesa");
  return c;
}

/** Para piezas que también viven fuera de la mesa (sin ella, solo lectura). */
export const useMesaOpcional = () => useContext(Contexto);

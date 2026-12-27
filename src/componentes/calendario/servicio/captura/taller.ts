import type { ReactNode } from "react";
import type { AusenciaAgenda, EventoAgenda } from "@/lib/dominio/agenda";
import type { Calendario, CapaCalendario } from "@/lib/dominio/agenda-calendario";
import type { GuardarAgenda } from "./useCambiosAgenda";

export type ClaseAlta = "ausencia" | "evento" | "festivo" | "bloqueo";

export interface InicioAlta {
  dia: string;
  clase?: ClaseAlta;
  hora?: string;
  /** El día se eligió en el calendario: lo siguiente es la otra fecha. */
  puesto?: boolean;
}

/** Lo que enseña la hoja. */
export type PasoCaptura =
  | ({ tipo: "alta" } & InicioAlta)
  | { tipo: "ausencia"; ausencia: AusenciaAgenda }
  | { tipo: "evento"; evento: EventoAgenda }
  | { tipo: "suplente"; ausencia: AusenciaAgenda }
  | { tipo: "guardias"; dias: string[] }
  | {
      tipo: "cirugias";
      persona: { id: string; nombre: string };
      fechas: { desde: string; hasta: string };
      /** Es un suplente de fuera: solo las de los días que no entra. */
      sinAcceso?: boolean;
    };

/** Lo que comparten las hojas. */
export interface Taller {
  calendario: Calendario;
  hoy: string;
  puedeFestivos: boolean;
  guardarEnAgenda: GuardarAgenda;
  guardando: boolean;
  aviso: ReactNode;
  abierta: boolean;
  abrir: (paso: PasoCaptura) => void;
  cerrar: () => void;
  /** Lleva el calendario a ese día y enciende su capa, para ver lo que se guardó. */
  irA: (dia: string, capa: CapaCalendario) => void;
}

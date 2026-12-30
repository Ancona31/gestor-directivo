/**
 * Agenda del servicio (fase 11): lo que devuelve app.agenda_del_servicio (1409) y lo que se ve al
 * abrir cada cosa que se guarda. Puro: sin React ni red. Fechas «AAAA-MM-DD» y horas «HH:MM» del
 * hospital. Festivos y cirugías se leen aparte (app.tablero_servicio).
 *
 * Los campos opcionales son solo del jefe: a los demás la base no se los envía.
 */
import type { TipoAusencia } from "./plantilla";
import { sumarDias } from "./quirofano/dia";

/** Lo que la agenda pide de una vez, a lo más (62 días de diferencia). */
export const DIAS_MAXIMOS_AGENDA = 62;
/** Vacaciones de un médico de base al año; con más, avisa. */
export const PERIODOS_BASE_AL_ANIO = 4;

export interface PersonaAgenda {
  id: string;
  nombre: string;
}

export interface AusenciaAgenda {
  id: string;
  persona: PersonaAgenda & { tipo: "jefe" | "medico_base" | "residente" };
  desde: string;
  hasta: string;
  /** Nulo para quien no es el jefe ni el propio ausente: solo sabe que está ausente. */
  tipo: TipoAusencia | null;
  suplente: PersonaAgenda | null;
  /** Días de su guardia que sí cubre. */
  cubre?: string[];
}

export type TipoEventoAgenda = "sesion" | "junta" | "cocoit" | "clase" | "otro";

export const TIPOS_EVENTO_AGENDA: Record<TipoEventoAgenda, string> = {
  sesion: "Sesión",
  junta: "Junta",
  cocoit: "COCOIT",
  clase: "Clase",
  otro: "Otro",
};

export interface DatosEvento {
  tipo: TipoEventoAgenda;
  /** El suyo; en «otro», siempre. Nulo: se llama como su tipo. */
  nombre: string | null;
  dia: string;
  hora: string;
  /** Minutos; termina el mismo día. */
  duracion: number;
  semanal: boolean;
}

/** Un día en que cae un evento. `serie` es el primer día: el `dia` que se ve al cambiar todos. */
export interface EventoAgenda extends DatosEvento {
  id: string;
  serie: string;
}

export interface ResidenteAgenda extends PersonaAgenda {
  grado: string | null;
}

export interface GuardiaAgenda {
  dia: string;
  guardia: { id: string; nombre: string } | null;
  cubren: ResidenteAgenda[];
  faltan: (ResidenteAgenda & { hasta: string })[];
  suplente: ResidenteAgenda | null;
  /** En un día que ya pasó: los de hoy que todavía no estaban. No cuentan como integrantes de ese día. */
  entraron?: (ResidenteAgenda & { desde: string })[];
  /** Quedan menos del mínimo o nadie de grado alto. */
  corta?: boolean;
}

export interface FechasSinVacaciones {
  id: string;
  desde: string;
  hasta: string;
  motivo: string | null;
}

export interface ReglasResidentes {
  /** Periodos de vacaciones al año. */
  periodos: number;
  /** Días hábiles de cada periodo. */
  dias_periodo: number;
  minimo_guardia: number;
  /** Al menos uno de este grado o más; nulo, no se pide. */
  grado_alto: string | null;
}

/** Al entrar los R1: rearmar todas las guardias o solo cambiar a quien entra y sale. */
export type DecisionR1 = "rearmar" | "cambiar";

export interface Agenda {
  desde: string;
  hasta: string;
  hoy: string;
  ausencias: AusenciaAgenda[];
  eventos: EventoAgenda[];
  guardias: GuardiaAgenda[];
  sin_vacaciones: FechasSinVacaciones[];
  reglas?: ReglasResidentes;
  /** Por año; el que no está, no se ha decidido. */
  r1?: Record<string, DecisionR1>;
}

/** Los datos de una ausencia que se guardan. */
export interface DatosAusenciaAgenda {
  tipo: TipoAusencia;
  desde: string;
  hasta: string;
  /** Personal id del médico de base que lo suple; nulo, todavía nadie. */
  suplente: string | null;
  cubre: string[];
}

/** Un suplente que no es del servicio: se da de alta con la ausencia y solo entra en esas fechas. */
export interface SuplenteDeFuera {
  nombre: string;
  matricula: string;
  /** El id de quien ya tenía esa matrícula, si el jefe confirmó que es la misma persona. */
  misma?: string;
}

/** Los días que entra un suplente de fuera: los de ahora; si no, los que siguen; si no, los últimos. */
export interface PeriodoDeFuera {
  desde: string;
  hasta: string;
  cuando: "ahora" | "despues" | "antes";
  /** El primer día que se le puede dar su código, que dura 7 días (app.persona_para_codigo, 1446). */
  codigoDesde: string;
}

export function periodoDeFuera(
  suple: readonly { desde: string; hasta: string }[],
  hoy: string,
): PeriodoDeFuera | null {
  const en = (cuando: PeriodoDeFuera["cuando"], p?: { desde: string; hasta: string }) =>
    p ? { desde: p.desde, hasta: p.hasta, cuando, codigoDesde: sumarDias(p.desde, -6) } : null;
  const orden = [...suple].sort((a, b) => a.desde.localeCompare(b.desde));
  const ahora = orden.filter((p) => p.desde <= hoy && p.hasta >= hoy);
  return (
    en("ahora", ahora.sort((a, b) => b.hasta.localeCompare(a.hasta))[0]) ??
    en(
      "despues",
      orden.find((p) => p.desde > hoy),
    ) ??
    en("antes", orden.sort((a, b) => b.hasta.localeCompare(a.hasta))[0])
  );
}

/** Suplente de guardia de cada día: residente, o nulo para quitarlo. */
export type SuplentesDeGuardia = Record<string, string | null>;

/** Lo que contesta quitar una ausencia, para «Deshacer». Sin `datos`, ya la había quitado otra persona. */
export interface AusenciaQuitada {
  id: string;
  persona?: string;
  datos?: DatosAusenciaAgenda;
  /** Suplentes de guardia que se soltaron al quitarla. */
  guardias?: SuplentesDeGuardia;
}

/** Lo que contesta quitar un evento. Sin `quitado`, ya lo había quitado otra persona: no hay nada que deshacer. */
export interface EventoQuitado {
  id: string;
  quitado?: true;
}

/** Lo visto al abrir una ausencia: sus datos y los suplentes de guardia de esos días. */
export type AusenciaVista = Partial<DatosAusenciaAgenda> & { guardias: SuplentesDeGuardia };

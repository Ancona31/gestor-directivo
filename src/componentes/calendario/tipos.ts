/**
 * Tipos de los eventos del calendario. Unión discriminada por `tipo`: cada
 * variante trae solo los campos que le tocan y el compilador obliga a tratar
 * las tres en cada `switch`.
 *
 * Fechas: cadenas ISO sin desfase ("2026-12-01T08:00:00") en hora de pared de
 * Mérida, o solo fecha ("2026-12-01") para eventos de todo el día. El
 * calendario no convierte zonas: lo que llega es lo que se pinta.
 */

export type Turno = "matutino" | "vespertino";

/** Igual que `cat_procedimientos.complejidad` del modelo de datos. */
export type Complejidad = "menor" | "mayor" | "alta";

/**
 * Estado de una cirugía en el calendario. Combina el desenlace de la
 * programación con el semáforo de material (§5.12: rojo si la osteosíntesis no
 * está confirmada).
 */
export type EstadoCirugia =
  | "programada" // pendiente, material aún sin revisar
  | "lista" // pendiente con material y valoración confirmados
  | "falta_material" // pendiente, material sin confirmar
  | "realizada"
  | "suspendida";

/** Igual que `ausentismos.tipo`. */
export type MotivoAusencia = "vacaciones" | "incapacidad" | "permiso" | "comision" | "otro";

export type EstadoAusencia = "con_suplente" | "sin_suplente";

export type CategoriaEventoServicio = "guardia" | "cocoit" | "junta" | "otro";

export type EstadoEventoServicio = "confirmado" | "tentativo";

interface EventoBase {
  id: string;
  titulo: string;
  inicio: string;
  fin?: string;
  todoElDia?: boolean;
  /** Si se puede arrastrar. Por omisión lo decide el tipo (ver `esMovible`). */
  movible?: boolean;
}

export interface EventoCirugia extends EventoBase {
  tipo: "cirugia";
  estado: EstadoCirugia;
  paciente: string;
  procedimiento: string;
  cirujano: string;
  quirofano: string;
  turno: Turno;
  complejidad?: Complejidad;
}

export interface EventoAusencia extends EventoBase {
  tipo: "ausencia";
  estado: EstadoAusencia;
  persona: string;
  motivo: MotivoAusencia;
  suplente?: string;
}

export interface EventoServicio extends EventoBase {
  tipo: "evento_servicio";
  estado: EstadoEventoServicio;
  categoria: CategoriaEventoServicio;
  lugar?: string;
}

export type EventoCalendario = EventoCirugia | EventoAusencia | EventoServicio;

export type TipoEvento = EventoCalendario["tipo"];

export const TIPOS_EVENTO: readonly TipoEvento[] = ["cirugia", "ausencia", "evento_servicio"];

export type VistaCalendario = "mes" | "semana" | "agenda";

export interface FechaElegida {
  /** AAAA-MM-DD o AAAA-MM-DDTHH:MM:SS (hora de pared). */
  fecha: string;
  todoElDia: boolean;
}

export interface MovimientoEvento {
  evento: EventoCalendario;
  inicio: string;
  fin: string | null;
  todoElDia: boolean;
}

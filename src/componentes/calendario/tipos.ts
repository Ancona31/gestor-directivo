/**
 * Tipos de los eventos del calendario. Unión discriminada por `tipo`: cada
 * variante trae solo los campos que le tocan y el compilador obliga a tratar
 * las tres en cada `switch`.
 *
 * Fechas (contrato de zona, ver `zona.ts`):
 * - Con hora: instante ISO CON zona ("2026-12-01T14:00:00Z" o
 *   "2026-12-01T08:00:00-06:00"), como lo entrega un `timestamptz`. Sin zona
 *   se rechaza.
 * - Todo el día: fecha del hospital "AAAA-MM-DD"; `fin` es exclusivo.
 * El calendario pinta SIEMPRE la hora del hospital, sea cual sea la del navegador.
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
export type MotivoAusencia =
  "vacaciones" | "incapacidad" | "permiso" | "comision" | "curso" | "otro";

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
  /** Null para quien no es el jefe ni la propia persona: ve «Ausente», sin el porqué (0270). */
  motivo: MotivoAusencia | null;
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
  /** Fecha del hospital AAAA-MM-DD. */
  fecha: string;
  /** Instante ISO UTC ("…Z") si se eligió una hora; `null` si fue el día. */
  instante: string | null;
  todoElDia: boolean;
}

export interface MovimientoEvento {
  evento: EventoCalendario;
  /** Instante ISO UTC ("…Z"), o fecha del hospital AAAA-MM-DD si es de todo el día. */
  inicio: string;
  /** Igual que `inicio`; para todo el día es exclusivo. */
  fin: string | null;
  todoElDia: boolean;
}

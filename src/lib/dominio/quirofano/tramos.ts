/**
 * Reparto de las salas del hospital (Q1, 0860–0862): de quién es cada tramo (sala × día × turno)
 * y las reglas de la configuración de una sala. Lógica pura, sin React ni red.
 *
 * Espejo de `app.tramos_de_la_unidad` / `app.dueno_del_tramo` (0862) con las mismas reglas:
 *   1. Una excepción vigente de esa fecha (la del turno manda sobre la del día completo).
 *   2. Un turno que la sala no opera, o sábado y domingo si la sala no opera fin de semana: sin turno.
 *   3. Sala fija de un solo servicio: ese servicio.
 *   4. La semana tipo (día ISO × turno); sin casilla: sin turno.
 *   «Ofrecido» = tramo de un servicio en una sala que ofrece sus huecos libres: lo que no llene su
 *   dueño sale «Disponible» para los demás.
 *
 * Y de las transiciones de `app.fn_guardar_sala` (0861), para que la pantalla anticipe lo que hará
 * la base (volverse fija, pasar a lista, quitar un servicio de la lista).
 *
 * Fechas «AAAA-MM-DD»; ids opacos (uuid).
 */

import { type TurnoQuirurgico } from "./tiempo";
import type { AdmiteSala, AsignacionTramo } from "./tipos";

/** Una casilla de la semana tipo: día ISO (lunes 1 … domingo 7) × turno. */
export interface CasillaSemana {
  dia: number;
  turno: TurnoQuirurgico;
  asignacion: "servicio" | "colegiada" | "sin_turno";
  servicioHospitalId: string | null;
}

/** Una sala tal como la configura el hospital (forma de `app.configuracion_quirofano()`). */
export interface SalaConfig {
  id: string;
  nombre: string;
  orden: number;
  /** «¿Esta sala es fija de un solo servicio?»: el servicio del hospital, o null. */
  fija: string | null;
  admite: AdmiteSala;
  /** Solo cuenta con `admite = "lista"`. */
  permitidos: readonly string[];
  ofreceHuecos: boolean;
  turnos: readonly TurnoQuirurgico[];
  operaFinDeSemana: boolean;
  version: number;
  semana: readonly CasillaSemana[];
}

/** Excepción por fecha: turno null = el día completo. «cerrada» = sin quirófano en esa sala. */
export interface ExcepcionSala {
  id: string;
  salaId: string;
  fecha: string;
  turno: TurnoQuirurgico | null;
  asignacion: "servicio" | "colegiada" | "cerrada";
  servicioHospitalId: string | null;
  motivo: string | null;
}

export interface DuenoTramo {
  asignacion: AsignacionTramo;
  servicioHospitalId: string | null;
  ofrecido: boolean;
  excepcionId: string | null;
}

export interface Tramo extends DuenoTramo {
  salaId: string;
  fecha: string;
  turno: TurnoQuirurgico;
}

// ── Qué se ve de un tramo ────────────────────────────────────────────────────

/** Lo mínimo de un servicio del hospital para nombrarlo. */
export interface ServicioNombrado {
  id: string;
  nombre: string;
  abreviatura: string;
}

/**
 * Cómo se ve un hueco libre del tramo para quien mira: «Libre» (su tramo o colegiada),
 * «Disponible» (de otro servicio que ofrece sus huecos), «Solo ORT» (de otro que no los ofrece) o
 * null (sin turno o cerrada: no hay hueco).
 */
export function etiquetaHueco(
  dueno: Pick<DuenoTramo, "asignacion" | "servicioHospitalId" | "ofrecido">,
  servicioPropio: string | null,
  servicios: ReadonlyMap<string, ServicioNombrado>,
): string | null {
  if (dueno.asignacion === "sin_turno" || dueno.asignacion === "cerrada") return null;
  if (dueno.asignacion === "colegiada") return "Libre";
  if (dueno.servicioHospitalId === servicioPropio) return "Libre";
  if (dueno.ofrecido) return "Disponible";
  const s = dueno.servicioHospitalId ? servicios.get(dueno.servicioHospitalId) : undefined;
  return `Solo ${s?.abreviatura ?? "su servicio"}`;
}

// ── Reglas de la configuración de una sala (espejo de app.fn_guardar_sala) ──

/** ¿Puede ese servicio usar la sala (cargar en sus casillas o colegiada)? */
export function admiteServicio(sala: SalaConfig, servicioHospitalId: string): boolean {
  if (sala.fija) return sala.fija === servicioHospitalId;
  return sala.admite === "todos" || sala.permitidos.includes(servicioHospitalId);
}

/** Une dos listas en llano: «OFT, ORL y colegiada». */
export function yLista(partes: readonly string[]): string {
  if (partes.length < 2) return partes.join("");
  return `${partes.slice(0, -1).join(", ")} y ${partes[partes.length - 1]}`;
}

// ── Lectura de la base ───────────────────────────────────────────────────────

/** Una sala como la devuelve `app.configuracion_quirofano()` (snake_case). */
export interface SalaBd {
  id: string;
  nombre: string;
  orden: number;
  fija: string | null;
  admite: AdmiteSala;
  permitidos: string[];
  ofrece_huecos: boolean;
  turnos: TurnoQuirurgico[];
  opera_fin_de_semana: boolean;
  version: number;
  semana: {
    dia: number;
    turno: TurnoQuirurgico;
    asignacion: CasillaSemana["asignacion"];
    servicio_hospital_id: string | null;
  }[];
}

export interface ExcepcionBd {
  id: string;
  sala_id: string;
  fecha: string;
  turno: TurnoQuirurgico | null;
  asignacion: ExcepcionSala["asignacion"];
  servicio_hospital_id: string | null;
  motivo: string | null;
}

export function salaDeLaBase(s: SalaBd): SalaConfig {
  return {
    id: s.id,
    nombre: s.nombre,
    orden: s.orden,
    fija: s.fija,
    admite: s.admite,
    permitidos: s.permitidos ?? [],
    ofreceHuecos: s.ofrece_huecos,
    turnos: s.turnos ?? [],
    operaFinDeSemana: s.opera_fin_de_semana,
    version: s.version,
    semana: (s.semana ?? []).map((c) => ({
      dia: c.dia,
      turno: c.turno,
      asignacion: c.asignacion,
      servicioHospitalId: c.servicio_hospital_id,
    })),
  };
}

export function excepcionDeLaBase(e: ExcepcionBd): ExcepcionSala {
  return {
    id: e.id,
    salaId: e.sala_id,
    fecha: e.fecha,
    turno: e.turno,
    asignacion: e.asignacion,
    servicioHospitalId: e.servicio_hospital_id,
    motivo: e.motivo,
  };
}

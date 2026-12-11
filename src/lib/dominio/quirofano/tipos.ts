import type { Database } from "@/tipos/bd";

/**
 * Contrato de Quirófano (Q0, migraciones 0850–0851; docs/propuestas/quirofano-plan-tecnico.md §1.1,
 * §2.1 y §3). Lo usan todos los paquetes que siguen: enums de la base con su orden, rótulos en
 * llano, valores de las columnas nuevas de `cirugias` y de `solicitudes_material`, y el tema en
 * vivo `quirofano:<unidad>`. Sin React ni red.
 *
 * Los arreglos repiten los enums de la base EN SU ORDEN (la prueba los compara con `src/tipos/bd.ts`,
 * que se regenera de las migraciones): si una migración agrega un valor, la prueba falla hasta que
 * se agrega aquí.
 */

type Enum = Database["public"]["Enums"];

// ── Enums de la base ─────────────────────────────────────────────────────────

/** Turnos del quirófano de la unidad. El nocturno cruza la medianoche (fin < inicio). */
export const TURNOS_QUIRURGICOS = [
  "matutino",
  "vespertino",
  "nocturno",
] as const satisfies readonly Enum["turno_quirurgico"][];
export type TurnoQuirurgico = Enum["turno_quirurgico"];

/** Dueño de un tramo (sala, día, turno). `cerrada` solo en excepciones. */
export const ASIGNACIONES_TRAMO = [
  "servicio",
  "colegiada",
  "sin_turno",
  "cerrada",
] as const satisfies readonly Enum["asignacion_tramo"][];
export type AsignacionTramo = Enum["asignacion_tramo"];

/** Qué servicios admite una sala: todos (colegiada) o una lista. */
export const ADMITE_SALA = ["todos", "lista"] as const satisfies readonly Enum["admite_sala"][];
export type AdmiteSala = Enum["admite_sala"];

/** Estado de una programación viva: propuesta (tramo de colegiada o disponible) o programada. */
export const ESTADOS_PROGRAMACION = [
  "propuesta",
  "programada",
] as const satisfies readonly Enum["estado_programacion"][];
export type EstadoProgramacion = Enum["estado_programacion"];

/** Cómo se liberó una programación (nunca se borra). */
export const FINES_PROGRAMACION = [
  "desprogramada",
  "suspendida",
  "cancelada",
  "anulada",
] as const satisfies readonly Enum["fin_programacion"][];
export type FinProgramacion = Enum["fin_programacion"];

/** Herida quirúrgica (cierre; siempre se elige). */
export const TIPOS_HERIDA = [
  "limpia",
  "limpia_contaminada",
  "contaminada",
  "sucia_infectada",
] as const satisfies readonly Enum["tipo_herida"][];
export type TipoHerida = Enum["tipo_herida"];

/** Estado de una solicitud de material. */
export const ESTADOS_MATERIAL = [
  "solicitado",
  "confirmado",
  "sin_existencia",
] as const satisfies readonly Enum["estado_material"][];
export type EstadoMaterial = Enum["estado_material"];

/** De dónde viene una solicitud de material. */
export const ORIGENES_MATERIAL = [
  "piso",
  "externa",
  "colegiada",
  "urgencia",
] as const satisfies readonly Enum["origen_material"][];
export type OrigenMaterial = Enum["origen_material"];

/** Fase del ciclo semanal de la colegiada (etapa 4): no se guarda, se deriva al leer. */
export const FASES_CICLO = [
  "por_abrir",
  "carga",
  "en_sesion",
  "congelada",
  "cerrada",
  "pausada",
] as const satisfies readonly Enum["fase_ciclo"][];
export type FaseCiclo = Enum["fase_ciclo"];

// ── Valores de columnas (checks de 0850) ─────────────────────────────────────

/** `cirugias.sangre_tipo`: obligatorio si hay paquetes (1 a 10). */
export const TIPOS_SANGRE = [
  "O+",
  "O-",
  "A+",
  "A-",
  "B+",
  "B-",
  "AB+",
  "AB-",
  "sin_tipificar",
] as const;
export type TipoSangre = (typeof TIPOS_SANGRE)[number];
export const PAQUETES_SANGRE = { minimo: 1, maximo: 10 } as const;

/** `cirugias.cerrada_via`: el cierre se hizo con el QR de la hoja o a mano. */
export const VIAS_CIERRE = ["qr", "mano"] as const;
export type ViaCierre = (typeof VIAS_CIERRE)[number];

/** `cirugias.complicaciones_texto`: tope de caracteres. */
export const COMPLICACIONES_MAX = 300;

/** `solicitudes_material.confirmada_via`: quién confirmó el material. */
export const VIAS_CONFIRMACION_MATERIAL = ["jefe", "proveedor", "compromiso"] as const;
export type ViaConfirmacionMaterial = (typeof VIAS_CONFIRMACION_MATERIAL)[number];

/** Clave CIE-9 canónica (`79.35`, `00.A1`), igual que el check de la base y `cat_cie9` (Q2C). */
export const PATRON_CIE9 = /^[0-9]{2}(\.[0-9A-Z]{1,2})?$/;

// ── Rótulos en llano ─────────────────────────────────────────────────────────

export const ETIQUETA_TURNO: Record<TurnoQuirurgico, string> = {
  matutino: "Matutino",
  vespertino: "Vespertino",
  nocturno: "Nocturno",
};

export const ETIQUETA_HERIDA: Record<TipoHerida, string> = {
  limpia: "Limpia",
  limpia_contaminada: "Limpia contaminada",
  contaminada: "Contaminada",
  sucia_infectada: "Sucia o infectada",
};

export const ETIQUETA_MATERIAL: Record<EstadoMaterial, string> = {
  solicitado: "Solicitado",
  confirmado: "Confirmado",
  sin_existencia: "Sin existencia",
};

// ── Quién usa Quirófano (app.unidad_quirofano, 0850) ─────────────────────────

/**
 * Los grupos que ven el Quirófano de su unidad. Proveedor, kiosko y pantalla no (su unidad de
 * Quirófano es nula); el proveedor tiene su propia página.
 */
export const GRUPOS_QUIROFANO = [
  "jefe",
  "suplente",
  "medico_base",
  "residente",
  "colegiada",
  "moderador",
] as const;
export type GrupoQuirofano = (typeof GRUPOS_QUIROFANO)[number];

// ── En vivo (0851) ───────────────────────────────────────────────────────────

/** Prefijo del tema privado de la unidad: `quirofano:<unidad>`. Lo decide la base (`app.quirofano_canal`). */
export const PREFIJO_TEMA_QUIROFANO = "quirofano:";

/** Días máximos entre `desde` y `hasta` de `app.quirofano_version` (un mes a la vista). */
export const RANGO_HUELLA_DIAS = 62;

import type { Membrete } from "../membrete";

/**
 * Contrato de datos del censo impreso. Pensado para que lo llene una vista SQL
 * (una fila por estancia activa + contadores + cirugías del día previo) sin
 * lógica en la plantilla más allá de pintar: los cálculos clínicos (días de
 * estancia, estado deducido, médico tratante) llegan ya resueltos.
 *
 * Convenciones:
 * - Fechas de calendario: texto AAAA-MM-DD en hora de Mérida.
 * - `null` = sin dato (se imprime vacío o "—"); nunca se inventa un valor.
 * - Textos libres ya recortados; la plantilla no los trunca.
 */

/**
 * Estado de la estancia (enum `estado_estancia` de 0013_nucleo_clinico.sql
 * más `prealta`, decidida el 28-nov-2026 y aún no migrada).
 */
export type EstadoCenso =
  | "recien_ingresado"
  | "listo_para_programar"
  | "programado"
  | "en_evolucion"
  | "prealta"
  | "listo_para_alta"
  | "alta_demorada";

/** Un valor de laboratorio con la fecha de la toma. */
export interface MedicionLab {
  valor: number;
  /** AAAA-MM-DD de la toma. */
  fecha: string;
}

/** Últimos laboratorios de referencia. Cada uno `null` si no hay dato. */
export interface LaboratoriosCenso {
  /** Hemoglobina, g/dL. Rojo si < 10. */
  hb: MedicionLab | null;
  /** Tiempo de protrombina, segundos. Rojo si > 15. */
  tp: MedicionLab | null;
  /** Plaquetas por µL (p. ej. 142000). Rojo si < 150,000. */
  plaquetas: MedicionLab | null;
  /** Glucosa sérica, mg/dL. Rojo si > 200. */
  glucosa: MedicionLab | null;
  /** TSH, mUI/L. Solo si el paciente tiene enfermedad tiroidea; sin corte aún. */
  tsh: MedicionLab | null;
}

export type ResultadoValoracion = "pendiente" | "apto" | "no_apto" | "condicionada" | "no_requiere";

/** Valoración preoperatoria (VPO, medicina interna) o preanestésica (VPA). */
export interface ValoracionCenso {
  resultado: ResultadoValoracion;
  /** AAAA-MM-DD en que se emitió; null si está pendiente. */
  fecha: string | null;
  /** Clase de riesgo tal como la escribe quien valora ("Goldman II", "ASA III"…). */
  riesgo: string | null;
}

export interface PacienteCenso {
  /** Id de la estancia: clave estable de la fila. */
  id: string;
  cama: string | null;
  /** NSS tal como se imprime (11 dígitos con verificador: la base guarda los 10 canónicos y `nssCompleto` los completa); null si el ingreso es provisional. */
  nss: string | null;
  /** Agregado médico (distingue titular y beneficiarios). */
  agregado: string | null;
  nombre: string;
  /** Edad en años cumplidos a la fecha de la bitácora. */
  edad: number | null;
  sexo: "M" | "F" | null;
  /** AAAA-MM-DD del ingreso a piso. */
  ingreso: string;
  /** Días naturales de estancia a la fecha de la bitácora (ya calculados). */
  diasEstancia: number;
  diagnostico: {
    texto: string;
    cie10: string | null;
    /** Comorbilidades en texto breve ("DM2", "HAS"…). */
    comorbilidades: string[];
  };
  /** Nombre corto del médico tratante asignado por el rol ("Dr. Prueba Uno"). */
  medicoTratante: string | null;
  estado: EstadoCenso;
  /** Motivo del estado cuando aplica (en evolución, alta demorada). */
  estadoMotivo: string | null;
  /** AAAA-MM-DD de la cirugía si está programado. */
  fechaCirugia: string | null;
  /** Bandera "grave": el paciente sale en la sección de graves. */
  grave: boolean;
  graveMotivo: string | null;
  alergias: string[];
  /** Afirmación explícita "sin alergias conocidas" (distinta de "sin dato"). */
  sinAlergiasConocidas: boolean;
  /** Anticoagulado: null si no; texto con el fármaco/detalle si sí ("" si sin detalle). */
  anticoagulante: string | null;
  /** Pendientes abiertos en orden de prioridad. */
  pendientes: string[];
  laboratorios: LaboratoriosCenso;
  /** null = aún no se registra nada de esa valoración. */
  vpo: ValoracionCenso | null;
  vpa: ValoracionCenso | null;
  /** Envío a tercer nivel en curso; null si no aplica. */
  tercerNivel: { fecha: string | null; folio: string | null } | null;
}

/** Salida del operado (decisión del 28-nov-2026). */
export type SalidaOperado = "alta" | "prealta" | "en_evolucion";

export interface CirugiaDiaPrevio {
  id: string;
  cama: string | null;
  paciente: string;
  planeada: string;
  /** true: se realizó la planeada. false: ver `realizada`. */
  fueLaPlaneada: boolean;
  /** Cirugía realizada cuando no fue la planeada. */
  realizada: string | null;
  /** Nombre corto de quien operó. */
  cirujano: string;
  /** Sangrado transquirúrgico en ml. > 100 sugiere Hb posquirúrgica. */
  sangradoMl: number | null;
  /** Complicaciones registradas; vacío = sin complicaciones. */
  complicaciones: string[];
  /** Material usado, en texto breve por pieza. */
  material: string[];
  salida: SalidaOperado;
  /** Motivo cuando la salida es "en evolución". */
  salidaMotivo: string | null;
}

export interface ContadoresCenso {
  /** Pacientes en piso al corte. */
  hospitalizados: number;
  ingresos: number;
  egresos: number;
  /** Listos para alta (incluye demorados) que siguen en piso. */
  pendientesDeEgresar: number;
  /** Pacientes con más de 7 días de estancia. */
  estanciaProlongada: number;
  /** Cirugías realizadas en la bitácora previa. */
  cirugiasRealizadas: number;
  /** Camas censables del servicio; null si no está configurado. */
  camas: number | null;
}

export interface DatosCenso {
  membrete: Membrete;
  /** Día X de la bitácora: corre de las 07:00 de X a las 06:59 de X+1 (Mérida). */
  fechaBitacora: string;
  contadores: ContadoresCenso;
  /** Todos los pacientes en piso; los graves se separan solos. Orden = orden impreso. */
  pacientes: PacienteCenso[];
  /** Cirugías realizadas el día previo a la bitácora. */
  cirugiasDiaPrevio: CirugiaDiaPrevio[];
  /** Leyenda en cada página ("DATOS DE PRUEBA"…). */
  leyenda?: string | null;
  /** Instante de generación; por omisión, ahora. */
  generadoEn?: Date;
}

/** Columnas del censo que se pueden mostrar, ocultar y reordenar. */
export type ColumnaCenso =
  | "numero"
  | "cama"
  | "afiliacion"
  | "nombre"
  | "edadSexo"
  | "ingreso"
  | "diagnostico"
  | "medico"
  | "estado"
  | "pendientes"
  | "laboratorios"
  | "valoraciones"
  | "tercerNivel";

/** Todas las columnas disponibles, en su orden natural. */
export const COLUMNAS_CENSO: readonly ColumnaCenso[] = [
  "numero",
  "cama",
  "afiliacion",
  "nombre",
  "edadSexo",
  "ingreso",
  "diagnostico",
  "medico",
  "estado",
  "pendientes",
  "laboratorios",
  "valoraciones",
  "tercerNivel",
];

/**
 * Columnas de fábrica. NSS/agregado, edad/sexo y tercer nivel no van como
 * columna propia: se imprimen dentro de "Paciente" y "Estado" para ganar
 * ancho. Si se piden como columna, salen de esas celdas.
 */
export const COLUMNAS_CENSO_FABRICA: readonly ColumnaCenso[] = COLUMNAS_CENSO.filter(
  (c) => c !== "afiliacion" && c !== "edadSexo" && c !== "tercerNivel",
);

export interface OpcionesCenso {
  /** Columnas visibles en su orden. Por omisión, todas. */
  columnas?: readonly ColumnaCenso[];
  /** Por omisión, carta. Oficio da más ancho para texto largo. */
  tamano?: "carta" | "oficio";
}

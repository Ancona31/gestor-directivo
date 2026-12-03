import type { Database } from "@/tipos/bd";

/** Enumerados de la base que usan las reglas del censo (0013, 0016, 0040). */
type Enum = Database["public"]["Enums"];
export type EstadoEstancia = Enum["estado_estancia"];
/**
 * Estado como se ve en pantallas, entrega e impreso: el guardado (ya efectivo) más «Completar
 * protocolo» (`en_protocolo`), que no se guarda: es un «recién ingresado» con más de
 * `recien_ingresado_horas` desde su ingreso (Ángel, 3 dic; regla en `estadoVisible`, reglas.ts).
 * Lo que se manda a la base (cambiar estado, embudos) sigue siendo `EstadoEstancia`.
 */
export type EstadoVisible = EstadoEstancia | "en_protocolo";
export type ViaIngreso = Enum["via_ingreso"];
export type TipoEgreso = Enum["tipo_egreso"];
export type TipoPendiente = Enum["tipo_pendiente"];
export type EstadoPendiente = Enum["estado_pendiente"];
export type OrigenPendiente = Enum["origen_pendiente"];
export type TipoValoracion = Enum["tipo_valoracion"];
export type ResultadoValoracion = Enum["resultado_valoracion"];
export type ContextoLaboratorio = Enum["contexto_laboratorio"];
export type SalidaOperado = Enum["salida_operado"];
export type EstadoCirugia = Enum["estado_cirugia"];
export type LadoDiagnostico = Enum["lado_diagnostico"];
export type MedioEgreso = Enum["medio_egreso"];
export type ValorActualizacion = Enum["valor_actualizacion"];
export type DecisionPendiente = Enum["decision_pendiente"];
export type TareaPreparacion = Enum["tarea_preparacion"];

/** Comorbilidades de opción rápida (0016, check estancias_comorbilidades). */
export type Comorbilidad = "hipertension" | "diabetes" | "tiroides" | "cardiopatia" | "otra";

/** Lo que impide operar además de "grave" (§4; 0040). */
/** @deprecated Ronda 2: ya no hay impedimentos; se marca grave con su motivo (MOTIVOS_GRAVE). */
export type Impedimento = "tce_sin_resolver" | "derrame_pleural";

export type ColorSemaforo = "verde" | "amarillo" | "rojo";

/** Estudios de laboratorio del censo (§6). No se capturan INR ni TTPa. */
export type EstudioLab = "hb" | "tp" | "plaquetas" | "glucosa" | "tsh";

export interface MedicionLab {
  valor: number;
  /** ISO 8601. */
  tomado_en: string;
  contexto: ContextoLaboratorio;
  laboratorio_id: string;
}

/** Último valor no anulado de cada estudio (app.censo_labs_vigentes). */
export type LabsVigentes = Record<EstudioLab, MedicionLab | null>;

export interface ValoracionVigente {
  valoracion_id: string;
  resultado: ResultadoValoracion;
  /** AAAA-MM-DD. */
  fecha: string;
  riesgo: string | null;
  nota: string | null;
  /** Quién valoró (0461): «Medicina interna», «Cardiología», «Anestesiología»; null en las de antes. */
  valoro?: string | null;
}

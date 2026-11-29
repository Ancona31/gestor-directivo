/**
 * Forma de lo que devuelve `app.censo_del_dia()` (0043_censo_lectura.sql). Fechas en ISO 8601
 * (timestamptz) o AAAA-MM-DD (date). Es el contrato entre la base y las vistas lista, tabla y
 * tablero; las reglas de este directorio derivan lo demás sobre estas filas.
 */
import type {
  EstadoCirugia,
  EstadoEstancia,
  LabsVigentes,
  OrigenPendiente,
  SalidaOperado,
  TipoEgreso,
  TipoPendiente,
  ValoracionVigente,
  ViaIngreso,
} from "./tipos";
import type { MotivoSemaforo } from "./semaforo";
import type { ColorSemaforo } from "./tipos";

export interface PendienteAbierto {
  id: string;
  tipo: TipoPendiente;
  descripcion: string | null;
  origen: OrigenPendiente;
  datos: Record<string, unknown>;
  creado_en: string;
  anterior_id: string | null;
}

export interface SalidaMarcada {
  salida: SalidaOperado;
  motivo: string | null;
  creado_en: string;
}

export interface FilaCenso {
  estancia_id: string;
  version: number;
  paciente: {
    id: string;
    nombre: string;
    /** 10 dígitos (forma canónica); null si es provisional. */
    nss: string | null;
    /** Los 11 con verificador, para copiar. */
    nss_completo: string | null;
    agregado: string | null;
    sexo: "M" | "F" | null;
    fecha_nacimiento: string | null;
    edad: number;
    tipo_sangre: string | null;
    alergias: string[];
    sin_alergias_conocidas: boolean;
    provisional: boolean;
  };
  /** null = en espera de asignación. */
  cama: string | null;
  via_ingreso: ViaIngreso;
  via_ingreso_detalle: string | null;
  ingreso_en: string;
  dias_estancia: number;
  dias_esperados: number;
  diagnostico: { cie10: string | null; descripcion: string | null; texto: string | null };
  comorbilidades: string[];
  comorbilidad_otra: string | null;
  estudios_imagen: string[];
  anticoagulante: boolean;
  anticoagulante_detalle: string | null;
  grave: boolean;
  grave_motivo: string | null;
  grave_desde: string | null;
  impedimentos: string[];
  estado: EstadoEstancia;
  estado_desde: string;
  estado_motivo: string | null;
  estado_manual: boolean;
  prealta_hasta: string | null;
  medico_tratante: { id: string; nombre: string | null } | null;
  reingreso: { de_id: string; dias: number } | null;
  envio_tercer_nivel: { fecha: string | null; folio: string | null } | null;
  horas_alta_demorada: number | null;
  labs: LabsVigentes;
  hb_posquirurgica: { valor: number; tomado_en: string; cirugia_id: string | null } | null;
  valoraciones: { vpo: ValoracionVigente | null; vpa: ValoracionVigente | null };
  pendientes: PendienteAbierto[];
  a_cargo_otro_servicio: {
    pendiente_id: string;
    motivo: string;
    servicio: string | null;
    desde: string;
    ultima_actualizacion: { texto: string; creado_en: string; fecha_bitacora: string } | null;
    actualizado_hoy: boolean;
  } | null;
  semaforo: { color: ColorSemaforo; motivos: MotivoSemaforo[] };
  cirugia: {
    id: string;
    estado: EstadoCirugia;
    entrada_quirofano: string | null;
    salida_quirofano: string | null;
    sangrado_ml: number | null;
    procedimiento: string | null;
    salida: SalidaMarcada | null;
  } | null;
  meta_tiempo: { nombre: string; horas_amarillo: number; horas_rojo: number } | null;
}

export interface EgresoDelDia {
  estancia_id: string;
  nombre: string;
  cama: string | null;
  nss: string | null;
  egreso_en: string;
  egreso_tipo: TipoEgreso;
}

export interface CirugiaDiaPrevio {
  cirugia_id: string;
  estancia_id: string | null;
  paciente: string;
  cama: string | null;
  estancia_activa: boolean;
  estado_paciente: EstadoEstancia | null;
  planeada: string | null;
  fue_la_planeada: boolean | null;
  realizada: string | null;
  sangrado_ml: number | null;
  sangrado: string | null;
  paciente_estable: boolean | null;
  entrada_quirofano: string | null;
  salida_quirofano: string | null;
  salida: SalidaMarcada | null;
}

export interface CensoCrudo {
  fecha_bitacora: string;
  desde: string;
  hasta: string;
  generado_en: string;
  servicio: { id: string; nombre: string } | null;
  config: unknown;
  ocupacion: {
    estancias_activas: number;
    en_cama_ajena: number;
    camas_censables: number | null;
    porcentaje: number | null;
  } | null;
  contadores_base: { ingresos: number; egresos: number; cirugias_realizadas: number };
  pacientes: FilaCenso[];
  egresos_del_dia: EgresoDelDia[];
  cirugias_dia_previo: CirugiaDiaPrevio[];
}

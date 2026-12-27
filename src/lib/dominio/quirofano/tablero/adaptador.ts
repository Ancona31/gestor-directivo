/**
 * Adaptador de la base a los tipos de vista del tablero (Q2A): lo que leen `app.tablero_servicio`,
 * `app.cola_piso` y (Q2B) `app.cola_externa` se convierte en `ContextoTablero`, `SalaTablero`,
 * `CirugiaTablero` y `PacienteCola`, sin tocar los componentes de Q2T. Puro: sin DOM ni red.
 *
 * Ids de la cola: en Piso, el de la ESTANCIA (aún no hay cirugía o está en cola); en consulta
 * externa, el de la CIRUGÍA. `referenciasDeCola` dice a la acción cuál mandar.
 *
 * La cola externa llega con la forma de `app.cola_externa` (Q2B, `FilaColaExterna`) y se vuelve
 * renglón con `pacienteDeColaExterna` (un solo camino). Las vigencias, el semáforo de espera y el
 * umbral de «prolongada» son los configurados del servicio (`app.vigencias_externa`); sin ellos,
 * los de fábrica.
 */
import type { CirujanoParaElegir } from "../cirujanos";
import { esTipoSangre, type Sangre } from "../sangre";
import type { HorarioTurno, TurnoQuirurgico } from "../tiempo";
import type { EstadoMaterial } from "../tipos";

import type { CirugiaTablero, EstadoCirugiaTablero, MaterialVista } from "./tipos";

// ── Lo que devuelve la base ─────────────────────────────────────────────────────────────────────

export interface SangreBd {
  paquetes: number;
  tipo: string;
}

export interface CirugiaBd {
  id: string;
  cirugia_id: string;
  version: number;
  sala_id: string;
  sala: string;
  sala_propia: boolean;
  fecha: string;
  turno: TurnoQuirurgico | null;
  inicio: string;
  fin: string;
  inicio_min: number;
  duracion_min: number;
  estado: "programada" | "propuesta" | "realizada";
  origen: "piso" | "externa" | "urgencia";
  estancia_id: string | null;
  paciente: string;
  nss: string | null;
  agregado: string | null;
  edad: number | null;
  diagnostico: string;
  diagnostico_cie10: string;
  procedimiento: string;
  procedimiento_cie9: string;
  cirujano_id: string | null;
  cirujano: string;
  cama: string | null;
  dias_estancia: number | null;
  mandada_por: string | null;
  material: { nombre: string; estado: EstadoMaterial; detalle?: string | null } | null;
  sangre: SangreBd | null;
  notas: string | null;
  /** 0965: la incapacidad (RT/EG) de la cirugía o, en Piso, la abierta del paciente. */
  incapacidad_tipo?: "RT" | "EG" | null;
  incapacidad_inicio?: string | null;
  prolongada?: boolean;
  nombre: string | null;
  ultimo_lote: string | null;
  /** E4B (0989): propuesta que la junta ya autorizó. */
  autorizada?: boolean;
  /** E4B (0989): el último movimiento que hizo alguien que no es del servicio (la colegiada). */
  cambio_colegiada?: {
    de: string;
    a: string;
    quien: string | null;
    cuando: string;
    posterior: boolean;
  } | null;
  /** E4B (0989): sus compromisos pendientes de la colegiada. */
  compromisos?: { texto: string; para_fecha: string; responsable: string | null }[];
  /** Piso 0960 (E4B, 0989): programado con laboratorios alterados: los textos. */
  labs_alterados?: string[] | null;
}

/** 1141: un renglón de `no_realizadas`: la cirugía como se ve, con su estado y su causa. */
export type NoRealizadaFilaBd = Omit<CirugiaBd, "estado"> & {
  estado: "suspendida" | "cancelada";
  no_realizada: NoRealizadaBd | null;
};

/** 1141: lo que dicen las lecturas de una suspendida o cancelada en su lugar. */
export interface NoRealizadaBd {
  tipo: "suspendida" | "cancelada";
  causa: string;
  causa_texto: string;
  detalle: string | null;
  que_falta: string | null;
  quien: string | null;
  cuando: string;
  cirugia_id: string;
  reprogramable: boolean;
  /** Solo el tablero colegiado: es del servicio de Argus de la sesión. */
  del_servicio?: boolean;
}

export interface TableroBd {
  hoy: string;
  zona: string;
  desde: string;
  hasta: string;
  servicio: string | null;
  servicio_hospital: { id: string; abreviatura: string; color: number } | null;
  estrenado: boolean;
  puede_programar: boolean;
  preparacion_min: number;
  turnos: HorarioTurno[];
  salas: {
    id: string;
    nombre: string;
    orden: number;
    turnos: TurnoQuirurgico[];
    fin_de_semana: boolean;
  }[];
  tramos: { sala_id: string; fecha: string; turno: TurnoQuirurgico }[];
  cerrados: Record<string, string>;
  festivos: Record<string, string>;
  cirugias: CirugiaBd[];
  /** 1141: suspendidas y canceladas de hoy y de días pasados, en el lugar que tenían. */
  no_realizadas?: NoRealizadaFilaBd[];
  cirujanos: CirujanoParaElegir[];
  /** `tipo` solo le llega al jefe, a su suplente y a la propia persona (0270); a los demás, null. */
  ausencias: { personal_id: string; desde: string; hasta: string; tipo: string | null }[];
}

export interface MaterialPisoBd {
  requiere: boolean;
  solicitado: boolean;
  nombre: string;
  estado: EstadoMaterial;
  en?: string | null;
  por?: string | null;
}

export interface PacientePisoBd {
  estancia_id: string;
  cirugia_id: string | null;
  version: number;
  paciente: string;
  nss: string | null;
  agregado: string | null;
  edad: number | null;
  cama: string | null;
  dias_estancia: number;
  ingreso_en: string;
  reloj: { nombre: string; horas: number; horas_amarillo: number; horas_rojo: number } | null;
  diagnostico: string;
  diagnostico_cie10: string;
  procedimiento: string;
  procedimiento_cie9: string;
  tratante_id: string | null;
  tratante: string | null;
  material: MaterialPisoBd | null;
  /** «¿Requiere material?» de Piso (0968/0980): true Sí, false No, null sin contestar. */
  material_respuesta?: boolean | null;
  sangre: SangreBd | null;
  tipo_sangre: string | null;
  avisos: string[];
  sin_protocolo: { motivo: string; quien: string | null; cuando: string; falta: string[] } | null;
  /** Piso 0960 (E4B, 0986): «Programar de todos modos» con laboratorios alterados: los textos. */
  labs_alterados?: string[] | null;
  detenido: { titulo: string; detalle: string; por_material: boolean } | null;
  posicion: number | null;
}

// ── Conversión ──────────────────────────────────────────────────────────────────────────────────

const sangreDe = (s: SangreBd | null | undefined): Sangre | null =>
  s && esTipoSangre(s.tipo) && s.paquetes > 0 ? { paquetes: s.paquetes, tipo: s.tipo } : null;

const ESTADOS: readonly EstadoCirugiaTablero[] = ["programada", "propuesta", "realizada"];

function fechaHoraCorta(iso: string | null | undefined, zona: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  try {
    return new Intl.DateTimeFormat("es-MX", {
      timeZone: zona,
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(d);
  } catch {
    return "";
  }
}

export function cirugiaDeLaBase(c: CirugiaBd, zona = "UTC"): CirugiaTablero {
  const base: EstadoCirugiaTablero = ESTADOS.includes(c.estado) ? c.estado : "programada";
  const estado: EstadoCirugiaTablero = base === "programada" && c.autorizada ? "autorizada" : base;
  const cc = c.cambio_colegiada;
  const material: MaterialVista | null = c.material
    ? {
        nombre: c.material.nombre,
        estado: c.material.estado,
        detalle: c.material.detalle ?? undefined,
      }
    : null;
  return {
    id: c.id,
    salaId: c.sala_propia ? c.sala_id : null,
    salaColegiada: c.sala_propia ? undefined : c.sala,
    fecha: c.fecha,
    inicioMin: c.inicio_min,
    duracionMin: c.duracion_min,
    estado,
    origen: c.origen === "piso" ? "piso" : "externa",
    paciente: c.paciente,
    edad: c.edad ?? 0,
    nss: c.nss ?? "",
    agregado: c.agregado ?? "",
    diagnostico: c.diagnostico,
    diagnosticoCie10: c.diagnostico_cie10,
    procedimiento: c.procedimiento,
    procedimientoCie9: c.procedimiento_cie9,
    cirujano: c.cirujano,
    cama: c.cama ?? undefined,
    diasEstancia: c.dias_estancia ?? undefined,
    mandadaPor: c.mandada_por ?? undefined,
    incapacidad:
      (c.incapacidad_tipo === "RT" || c.incapacidad_tipo === "EG") && c.incapacidad_inicio
        ? { tipo: c.incapacidad_tipo, inicio: c.incapacidad_inicio }
        : null,
    material,
    sangre: sangreDe(c.sangre),
    cambioEnColegiada: cc
      ? {
          de: cc.de,
          a: cc.a,
          quien: cc.quien ?? "la colegiada",
          cuando: fechaHoraCorta(cc.cuando, zona),
          posterior: !!cc.posterior,
        }
      : null,
    compromisos: (c.compromisos ?? []).map((k) => ({
      texto: k.texto,
      paraFecha: k.para_fecha,
      responsable: k.responsable ?? "",
    })),
    labsAlterados: c.labs_alterados?.length ? c.labs_alterados : null,
    notas: c.notas ?? undefined,
    version: c.version,
  };
}

/** Un renglón de «Suspendidas» (`app.cola_suspendidas`, Q3B 0941). */
export interface SuspendidaBd {
  cirugia_id: string;
  origen: "piso" | "externa";
  estancia_id: string | null;
  paciente: string;
  nss: string | null;
  agregado: string | null;
  edad: number | null;
  cama: string | null;
  dias_estancia: number | null;
  diagnostico: string;
  diagnostico_cie10: string;
  procedimiento: string;
  procedimiento_cie9: string;
  cirujano: string;
  material: { nombre: string; estado: EstadoMaterial } | null;
  sangre: SangreBd | null;
  tipo_sangre: string | null;
  suspension: {
    fecha: string;
    lugar: string;
    causa_texto: string;
    que_falta: string | null;
    reprogramable: boolean;
    motivo: string | null;
  };
}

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
import { esTipoSangre, type Sangre, type TipoSangre } from "../sangre";
import type { HorarioTurno, TurnoQuirurgico } from "../tiempo";
import type { EstadoMaterial } from "../tipos";
import { PROLONGADA_DIAS_DE_FABRICA } from "../incapacidad";
import { pacienteDeColaExterna, type FilaColaExterna } from "../solicitud-externa";
import { VIGENCIAS_DE_FABRICA, type VigenciasMeses } from "../vigencias";
import { claveTramo } from "./ocupacion";
import type {
  CirugiaTablero,
  ColasTablero,
  ContextoTablero,
  EstadoCirugiaTablero,
  MaterialVista,
  NoRealizada,
  PacienteCola,
  SalaTablero,
} from "./tipos";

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
  cirujanos: { id: string; nombre: string }[];
  ausencias: { personal_id: string; desde: string; hasta: string; tipo: string }[];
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

const tipoDe = (t: string | null | undefined): TipoSangre | null =>
  t && esTipoSangre(t) ? t : null;

const NOMBRE_AUSENCIA: Record<string, string> = {
  vacaciones: "Está de vacaciones ese día",
  incapacidad: "Tiene incapacidad ese día",
  permiso: "Tiene permiso ese día",
  comision: "Está de comisión ese día",
};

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

/** 1141: la suspendida o cancelada (del renglón de `no_realizadas`), o null. */
export function noRealizadaDeLaBase(
  n: NoRealizadaBd | null | undefined,
  zona: string,
  delServicio = true,
): NoRealizada | null {
  if (!n || (n.tipo !== "suspendida" && n.tipo !== "cancelada")) return null;
  return {
    tipo: n.tipo,
    causa: n.causa_texto || n.causa,
    detalle: n.detalle || null,
    queFalta: n.que_falta || null,
    quien: n.quien ?? "",
    cuando: fechaHoraCorta(n.cuando, zona),
    cirugiaId: n.cirugia_id,
    reprogramable: n.tipo === "suspendida" && !!n.reprogramable,
    delServicio: n.del_servicio ?? delServicio,
  };
}

/**
 * Las suspendidas y canceladas de la lectura (1141), con su estado: van APARTE de las cirugías del
 * tablero (no ocupan nada). Las que no traen su causa no se muestran.
 */
export function noRealizadasDeLaBase(
  l: readonly NoRealizadaFilaBd[] | undefined,
  zona: string,
): CirugiaTablero[] {
  const out: CirugiaTablero[] = [];
  for (const c of l ?? []) {
    const n = noRealizadaDeLaBase(c.no_realizada, zona);
    if (n)
      out.push({
        ...cirugiaDeLaBase({ ...c, estado: "programada" }, zona),
        estado: n.tipo,
        noRealizada: n,
      });
  }
  return out;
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

export function pacientePisoDeLaBase(p: PacientePisoBd, zona: string): PacienteCola {
  const m = p.material;
  const detalleMaterial = m?.solicitado
    ? [m.por ? `Lo pidió ${m.por}` : "Solicitado", fechaHoraCorta(m.en, zona)]
        .filter(Boolean)
        .join(" · ")
    : undefined;
  return {
    id: p.estancia_id,
    origen: "piso",
    paciente: p.paciente,
    edad: p.edad ?? 0,
    nss: p.nss ?? "",
    agregado: p.agregado ?? "",
    diagnostico: p.diagnostico,
    diagnosticoCie10: p.diagnostico_cie10,
    procedimiento: p.procedimiento,
    procedimientoCie9: p.procedimiento_cie9,
    cirujano: p.tratante ?? "",
    cama: p.cama ?? undefined,
    diasEstancia: p.dias_estancia,
    relojCaderaHoras: p.reloj ? p.reloj.horas : null,
    material:
      m && m.solicitado ? { nombre: m.nombre, estado: m.estado, detalle: detalleMaterial } : null,
    requiereMaterial: !!m && m.requiere && !m.solicitado,
    materialRespuesta: p.material_respuesta ?? null,
    sangre: sangreDe(p.sangre),
    tipoSangreExpediente: tipoDe(p.tipo_sangre),
    avisos: p.avisos ?? [],
    labsAlterados: p.labs_alterados?.length ? p.labs_alterados : null,
    sinProtocolo: p.sin_protocolo
      ? {
          falta: p.sin_protocolo.falta ?? [],
          motivo: p.sin_protocolo.motivo,
          quien: p.sin_protocolo.quien ?? "",
          cuando: fechaHoraCorta(p.sin_protocolo.cuando, zona),
        }
      : null,
    detenido: p.detenido
      ? {
          titulo: p.detenido.titulo,
          detalle: p.detenido.detalle,
          porMaterial: p.detenido.por_material,
        }
      : null,
    faltaCodigo: faltaCodigoDePiso(p),
  };
}

/**
 * 1138: qué código le falta a la cirugía de un paciente de Piso al programarlo (la cola trae ""
 * cuando no hay código: la operación de su cirugía en cola, el diagnóstico de su estancia).
 */
export function faltaCodigoDePiso(
  p: Pick<PacientePisoBd, "procedimiento_cie9" | "diagnostico_cie10">,
): { operacion: boolean; diagnostico: boolean } | null {
  const operacion = !(p.procedimiento_cie9 ?? "").trim();
  const diagnostico = !(p.diagnostico_cie10 ?? "").trim();
  return operacion || diagnostico ? { operacion, diagnostico } : null;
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

/** La suspendida por reprogramar como renglón de la cola (id = la cirugía: se reprograma la misma). */
export function pacienteSuspendidoDeLaBase(p: SuspendidaBd): PacienteCola {
  return {
    id: p.cirugia_id,
    origen: p.origen,
    paciente: p.paciente,
    edad: p.edad ?? 0,
    nss: p.nss ?? "",
    agregado: p.agregado ?? "",
    diagnostico: p.diagnostico,
    diagnosticoCie10: p.diagnostico_cie10,
    procedimiento: p.procedimiento,
    procedimientoCie9: p.procedimiento_cie9,
    cirujano: p.cirujano,
    cama: p.cama ?? undefined,
    diasEstancia: p.dias_estancia ?? undefined,
    material: p.material ? { nombre: p.material.nombre, estado: p.material.estado } : null,
    sangre: sangreDe(p.sangre),
    tipoSangreExpediente: tipoDe(p.tipo_sangre),
    suspension: {
      fecha: p.suspension.fecha,
      lugar: p.suspension.lugar,
      causa: p.suspension.causa_texto,
      falta: [p.suspension.que_falta, p.suspension.motivo].filter(Boolean).join(" · "),
      reprogramable: p.suspension.reprogramable,
    },
  };
}

/** A qué apunta cada renglón de la cola al programarlo. */
export type ReferenciaCola =
  | { origen: "piso"; estanciaId: string; sinProtocolo: boolean }
  | { origen: "externa"; cirugiaId: string }
  /** Suspendida (Q3B): se reprograma la misma cirugía, sin recapturar. */
  | { origen: "suspendida"; cirugiaId: string };

export interface TableroAdaptado {
  contexto: ContextoTablero;
  salas: SalaTablero[];
  cirugias: CirugiaTablero[];
  /** 1141: suspendidas y canceladas de hoy y días pasados (solo informativas). */
  noRealizadas: CirugiaTablero[];
  colas: ColasTablero;
  /** Acomodo a mano guardado (ids en orden) o null (vale el sugerido). */
  acomodo: { piso: string[] | null; externa: string[] | null };
  referencias: ReadonlyMap<string, ReferenciaCola>;
  /** Programación → su cirugía (para marcar el material). */
  cirugiasBd: ReadonlyMap<string, string>;
  /** Nombre del cirujano → su id (la hoja trabaja con nombres). */
  cirujanoId: (nombre: string) => string | null;
}

const enOrden = <T extends { posicion?: number | null }>(l: readonly T[], id: (x: T) => string) => {
  const con = l.filter((x) => x.posicion != null);
  if (!con.length) return null;
  return [...con].sort((a, b) => (a.posicion ?? 0) - (b.posicion ?? 0)).map(id);
};

/** Lo configurado del servicio para la consulta externa (`app.vigencias_externa`, Q2B). */
export interface ReglasExterna {
  vigencias: VigenciasMeses;
  /** Semáforo de espera, en días hábiles. */
  espera: number;
  /** «Prolongada»: más de estos días de incapacidad. */
  prolongada: number;
}

export const REGLAS_EXTERNA_DE_FABRICA: ReglasExterna = {
  vigencias: VIGENCIAS_DE_FABRICA,
  espera: 20,
  prolongada: PROLONGADA_DIAS_DE_FABRICA,
};

export function adaptarTablero(
  t: TableroBd,
  piso: readonly PacientePisoBd[],
  externa: readonly FilaColaExterna[],
  reglas: ReglasExterna = REGLAS_EXTERNA_DE_FABRICA,
  suspendidas: readonly SuspendidaBd[] = [],
): TableroAdaptado {
  const cirujanos = t.cirujanos ?? [];
  const porNombre = new Map(cirujanos.map((c) => [c.nombre, c.id]));
  const ausencias = t.ausencias ?? [];
  const contexto: ContextoTablero = {
    hoy: t.hoy,
    turnos: t.turnos,
    preparacionMin: t.preparacion_min,
    festivos: t.festivos ?? {},
    sinQuirofano: t.cerrados ?? {},
    tramos: new Set((t.tramos ?? []).map((x) => claveTramo(x.sala_id, x.fecha, x.turno))),
    vigencias: reglas.vigencias,
    esperaDiasHabiles: reglas.espera,
    prolongadaDias: reglas.prolongada,
    puedeProgramar: t.puede_programar,
    cirujanos: cirujanos.map((c) => c.nombre),
    ausenciaDe: (nombre, fecha) => {
      const id = porNombre.get(nombre);
      const a = id
        ? ausencias.find((x) => x.personal_id === id && x.desde <= fecha && fecha <= x.hasta)
        : null;
      return a ? (NOMBRE_AUSENCIA[a.tipo] ?? "Tiene una ausencia ese día") : null;
    },
    desde: t.desde,
    hasta: t.hasta,
    servicio: t.servicio ?? "tu servicio",
  };
  const referencias = new Map<string, ReferenciaCola>();
  for (const p of piso)
    referencias.set(p.estancia_id, {
      origen: "piso",
      estanciaId: p.estancia_id,
      // Sin protocolo completo (camino 2) o laboratorios alterados (0960): quien programa ya lo vio
      // en la hoja; se manda la confirmación.
      sinProtocolo: !!p.sin_protocolo || !!p.labs_alterados,
    });
  for (const p of externa) referencias.set(p.id, { origen: "externa", cirugiaId: p.id });
  for (const p of suspendidas)
    referencias.set(p.cirugia_id, { origen: "suspendida", cirugiaId: p.cirugia_id });
  return {
    contexto,
    salas: (t.salas ?? []).map((s) => ({
      id: s.id,
      nombre: s.nombre,
      turnos: s.turnos,
      finDeSemana: s.fin_de_semana,
    })),
    cirugias: (t.cirugias ?? []).map((c) => cirugiaDeLaBase(c, t.zona)),
    noRealizadas: noRealizadasDeLaBase(t.no_realizadas, t.zona),
    colas: {
      piso: piso.map((p) => pacientePisoDeLaBase(p, t.zona)),
      externa: externa.map(pacienteDeColaExterna),
      suspendidas: suspendidas.map(pacienteSuspendidoDeLaBase),
    },
    acomodo: {
      piso: enOrden(piso, (p) => p.estancia_id),
      externa: enOrden(externa, (p) => p.id),
    },
    referencias,
    cirugiasBd: new Map((t.cirugias ?? []).map((c) => [c.id, c.cirugia_id])),
    cirujanoId: (nombre) => porNombre.get(nombre) ?? null,
  };
}

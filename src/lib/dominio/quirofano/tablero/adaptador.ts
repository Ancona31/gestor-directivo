/**
 * Adaptador de la base a los tipos de vista del tablero (Q2A): lo que leen `app.tablero_servicio`,
 * `app.cola_piso` y (Q2B) `app.cola_externa` se convierte en `ContextoTablero`, `SalaTablero`,
 * `CirugiaTablero` y `PacienteCola`, sin tocar los componentes de Q2T. Puro: sin DOM ni red.
 *
 * Ids de la cola: en Piso, el de la ESTANCIA (aún no hay cirugía o está en cola); en consulta
 * externa, el de la CIRUGÍA. `referenciasDeCola` dice a la acción cuál mandar.
 */
import { esTipoSangre, type Sangre, type TipoSangre } from "../sangre";
import type { HorarioTurno, TurnoQuirurgico } from "../tiempo";
import type { EstadoMaterial } from "../tipos";
import type { Incapacidad } from "../incapacidad";
import { PROLONGADA_DIAS_DE_FABRICA } from "../incapacidad";
import { VIGENCIAS_DE_FABRICA, type ProtocoloExterna } from "../vigencias";
import { claveTramo } from "./ocupacion";
import type {
  CirugiaTablero,
  ColasTablero,
  ContextoTablero,
  EstadoCirugiaTablero,
  MaterialVista,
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
  nombre: string | null;
  ultimo_lote: string | null;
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
  sangre: SangreBd | null;
  tipo_sangre: string | null;
  avisos: string[];
  sin_protocolo: { motivo: string; quien: string | null; cuando: string; falta: string[] } | null;
  detenido: { titulo: string; detalle: string; por_material: boolean } | null;
  posicion: number | null;
}

/**
 * Renglón de la cola de consulta externa (`app.cola_externa`, Q2B). Hasta que Q2B se integre la
 * lectura devuelve [] (la forma se ajusta al integrar; los campos opcionales no rompen nada).
 */
export interface PacienteExternaBd {
  cirugia_id: string;
  paciente: string;
  nss?: string | null;
  agregado?: string | null;
  edad?: number | null;
  diagnostico?: string | null;
  diagnostico_cie10?: string | null;
  procedimiento?: string | null;
  procedimiento_cie9?: string | null;
  cirujano?: string | null;
  incapacidad?: { tipo: "RT" | "EG"; inicio: string } | null;
  prioritaria?: boolean;
  ruta?: "ambulatoria" | "con_ingreso" | "hospitalizacion" | null;
  enviada_el?: string | null;
  mandada_por?: string | null;
  protocolo?: Partial<ProtocoloExterna> | null;
  archivos?: number | null;
  material?: { nombre: string; estado: EstadoMaterial } | null;
  requiere_material?: boolean;
  sangre?: SangreBd | null;
  tipo_sangre?: string | null;
  posicion?: number | null;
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

export function cirugiaDeLaBase(c: CirugiaBd): CirugiaTablero {
  const estado: EstadoCirugiaTablero = ESTADOS.includes(c.estado) ? c.estado : "programada";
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
    material,
    sangre: sangreDe(c.sangre),
    cambioEnColegiada: null,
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
    sangre: sangreDe(p.sangre),
    tipoSangreExpediente: tipoDe(p.tipo_sangre),
    avisos: p.avisos ?? [],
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
  };
}

export function pacienteExternaDeLaBase(p: PacienteExternaBd): PacienteCola {
  return {
    id: p.cirugia_id,
    origen: "externa",
    paciente: p.paciente,
    edad: p.edad ?? 0,
    nss: p.nss ?? "",
    agregado: p.agregado ?? "",
    diagnostico: p.diagnostico ?? "",
    diagnosticoCie10: p.diagnostico_cie10 ?? "",
    procedimiento: p.procedimiento ?? "",
    procedimientoCie9: p.procedimiento_cie9 ?? "",
    cirujano: p.cirujano ?? "",
    incapacidad: (p.incapacidad as Incapacidad | null | undefined) ?? null,
    prioritaria: !!p.prioritaria,
    ruta: p.ruta === "ambulatoria" ? "ambulatoria" : p.ruta ? "con_ingreso" : undefined,
    enviadaEl: p.enviada_el ?? undefined,
    mandadaPor: p.mandada_por ?? undefined,
    protocolo:
      p.protocolo && p.protocolo.laboratorios && p.protocolo.vpo && p.protocolo.vpa
        ? (p.protocolo as ProtocoloExterna)
        : undefined,
    archivos: p.archivos ?? undefined,
    material: p.material ?? null,
    requiereMaterial: !!p.requiere_material && !p.material,
    sangre: sangreDe(p.sangre),
    tipoSangreExpediente: tipoDe(p.tipo_sangre),
  };
}

/** A qué apunta cada renglón de la cola al programarlo. */
export type ReferenciaCola =
  | { origen: "piso"; estanciaId: string; sinProtocolo: boolean }
  | { origen: "externa"; cirugiaId: string };

export interface TableroAdaptado {
  contexto: ContextoTablero;
  salas: SalaTablero[];
  cirugias: CirugiaTablero[];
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

export function adaptarTablero(
  t: TableroBd,
  piso: readonly PacientePisoBd[],
  externa: readonly PacienteExternaBd[],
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
    vigencias: VIGENCIAS_DE_FABRICA,
    esperaDiasHabiles: 20,
    prolongadaDias: PROLONGADA_DIAS_DE_FABRICA,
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
      sinProtocolo: !!p.sin_protocolo,
    });
  for (const p of externa)
    referencias.set(p.cirugia_id, { origen: "externa", cirugiaId: p.cirugia_id });
  return {
    contexto,
    salas: (t.salas ?? []).map((s) => ({
      id: s.id,
      nombre: s.nombre,
      turnos: s.turnos,
      finDeSemana: s.fin_de_semana,
    })),
    cirugias: (t.cirugias ?? []).map(cirugiaDeLaBase),
    colas: {
      piso: piso.map((p) => pacientePisoDeLaBase(p, t.zona)),
      externa: externa.map(pacienteExternaDeLaBase),
      suspendidas: [],
    },
    acomodo: {
      piso: enOrden(piso, (p) => p.estancia_id),
      externa: enOrden(externa, (p) => p.cirugia_id),
    },
    referencias,
    cirugiasBd: new Map((t.cirugias ?? []).map((c) => [c.id, c.cirugia_id])),
    cirujanoId: (nombre) => porNombre.get(nombre) ?? null,
  };
}

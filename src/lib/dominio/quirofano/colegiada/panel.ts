/**
 * El panel de la junta de la colegiada (Q4B; especificación `quirofano-colegiada.md` §5, §5.1, §6.3
 * y §6.4; maqueta `quirofano-colegiada.html`: `vModerador`, `vCompromisos`, `solRow`).
 *
 * Tipos de la pantalla y su lectura desde `app.panel_colegiada` (0985): asistentes (el directorio
 * con su palomita), compromisos de esta junta, revisión de los de la sesión pasada, suspendidas de
 * la semana pasada (las de la app y las anotadas a mano), solicitudes de cambio y el resumen para
 * cerrar. Lo ven todos los de la colegiada; solo el moderador escribe (lo impone la base).
 */
import type { FaseCiclo } from "../tipos";

export type EstadoCompromiso = "pendiente" | "cumplido" | "no_cumplido";

export interface Compromiso {
  id: string;
  version: number;
  cicloId: string;
  texto: string;
  paraFecha: string;
  estado: EstadoCompromiso;
  responsable: string;
  responsablePersonalId: string | null;
  /** Servicio del hospital del responsable (para su abreviatura), si se sabe. */
  servicioHospitalId: string | null;
  programacion: {
    id: string;
    fecha: string;
    sala: string;
    inicioMin: number;
    servicioHospitalId: string;
    paciente: string;
  } | null;
}

export interface PersonaJunta {
  personalId: string;
  nombre: string;
  cargo: string;
  servicioHospitalId: string | null;
  servicioNombre: string | null;
  moderador: boolean;
  presente: boolean;
}

export interface SuspendidaJunta {
  id: string;
  servicioHospitalId: string;
  paciente: string;
  procedimiento: string;
  causa: string;
  /** De la app (servicio de Argus) o anotada a mano. */
  deLaApp: boolean;
  fecha: string | null;
}

export interface LugarSolicitud {
  salaId: string;
  sala: string;
  fecha: string;
  inicioMin: number;
  paciente: string | null;
  procedimiento: string | null;
  duracionMin: number | null;
}

export interface SolicitudCambio {
  id: string;
  version: number;
  tipo: "mover" | "cancelar" | "agregar";
  estado: "pendiente" | "aprobada" | "rechazada";
  motivo: string;
  rechazo: string | null;
  rechazoTexto: string | null;
  solicitadaEn: string;
  servicioHospitalId: string;
  solicitante: string;
  mia: boolean;
  programacionId: string | null;
  antes: LugarSolicitud | null;
  propuesta: LugarSolicitud | null;
}

export interface PanelColegiada {
  ciclo: {
    id: string;
    desde: string;
    hasta: string;
    juntaEn: string;
    fase: FaseCiclo;
    version: number;
  };
  anterior: { id: string; desde: string; hasta: string; juntaEn: string; cerrada: boolean } | null;
  directorio: PersonaJunta[];
  compromisos: Compromiso[];
  revision: Compromiso[];
  suspendidas: SuspendidaJunta[];
  solicitudes: SolicitudCambio[];
  resumen: { autorizar: number; compromisos: number; porRevisar: number; presentes: string[] };
}

type Crudo = Record<string, unknown>;
const obj = (v: unknown): Crudo => (v && typeof v === "object" ? (v as Crudo) : {});
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const txt = (v: unknown, d = ""): string => (typeof v === "string" ? v : d);
const num = (v: unknown, d = 0): number => (typeof v === "number" && Number.isFinite(v) ? v : d);
const opc = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

function compromisoDe(v: unknown): Compromiso {
  const k = obj(v);
  const p = k.programacion ? obj(k.programacion) : null;
  const e = txt(k.estado);
  return {
    id: txt(k.id),
    version: num(k.version, 1),
    cicloId: txt(k.ciclo_id),
    texto: txt(k.texto),
    paraFecha: txt(k.para_fecha),
    estado: e === "cumplido" || e === "no_cumplido" ? e : "pendiente",
    responsable: txt(k.responsable, "—"),
    responsablePersonalId: opc(k.responsable_personal_id),
    servicioHospitalId: opc(k.servicio_hospital_id),
    programacion: p
      ? {
          id: txt(p.id),
          fecha: txt(p.fecha),
          sala: txt(p.sala),
          inicioMin: num(p.inicio_min),
          servicioHospitalId: txt(p.servicio_hospital_id),
          paciente: txt(p.paciente),
        }
      : null,
  };
}

function lugarDe(v: unknown): LugarSolicitud | null {
  const l = obj(v);
  if (!l.fecha) return null;
  return {
    salaId: txt(l.sala_id),
    sala: txt(l.sala),
    fecha: txt(l.fecha),
    inicioMin: num(l.inicio_min),
    paciente: opc(l.paciente),
    procedimiento: opc(l.procedimiento),
    duracionMin: typeof l.duracion_min === "number" ? l.duracion_min : null,
  };
}

export function panelDeLaBase(crudo: unknown): PanelColegiada {
  const p = obj(crudo);
  const c = obj(p.ciclo);
  const a = p.anterior ? obj(p.anterior) : null;
  const s = obj(p.suspendidas);
  const r = obj(p.resumen);
  return {
    ciclo: {
      id: txt(c.id),
      desde: txt(c.desde),
      hasta: txt(c.hasta),
      juntaEn: txt(c.junta_en),
      fase: (txt(c.fase) || "por_abrir") as FaseCiclo,
      version: num(c.version, 1),
    },
    anterior: a
      ? {
          id: txt(a.id),
          desde: txt(a.desde),
          hasta: txt(a.hasta),
          juntaEn: txt(a.junta_en),
          cerrada: a.cerrada === true,
        }
      : null,
    directorio: lista(p.directorio)
      .map(obj)
      .map((d) => ({
        personalId: txt(d.personal_id),
        nombre: txt(d.nombre),
        cargo: txt(d.cargo),
        servicioHospitalId: opc(d.servicio_hospital_id),
        servicioNombre: opc(d.servicio_nombre),
        moderador: d.moderador === true,
        presente: d.presente === true,
      })),
    compromisos: lista(p.compromisos).map(compromisoDe),
    revision: lista(p.revision).map(compromisoDe),
    suspendidas: [
      ...lista(s.app)
        .map(obj)
        .map((x) => ({
          id: txt(x.id),
          servicioHospitalId: txt(x.servicio_hospital_id),
          paciente: txt(x.paciente),
          procedimiento: txt(x.procedimiento),
          causa: txt(x.causa),
          deLaApp: true,
          fecha: opc(x.fecha),
        })),
      ...lista(s.mano)
        .map(obj)
        .map((x) => ({
          id: txt(x.id),
          servicioHospitalId: txt(x.servicio_hospital_id),
          paciente: txt(x.paciente),
          procedimiento: txt(x.procedimiento),
          causa: txt(x.causa),
          deLaApp: false,
          fecha: null,
        })),
    ],
    solicitudes: lista(p.solicitudes)
      .map(obj)
      .map((x) => {
        const t = txt(x.tipo);
        const e = txt(x.estado);
        return {
          id: txt(x.id),
          version: num(x.version, 1),
          tipo: t === "cancelar" || t === "agregar" ? t : "mover",
          estado: e === "aprobada" || e === "rechazada" ? e : "pendiente",
          motivo: txt(x.motivo),
          rechazo: opc(x.rechazo),
          rechazoTexto: opc(x.rechazo_texto),
          solicitadaEn: txt(x.solicitada_en),
          servicioHospitalId: txt(x.servicio_hospital_id),
          solicitante: txt(x.solicitante, "—"),
          mia: x.mia === true,
          programacionId: opc(x.programacion_id),
          antes: lugarDe(x.antes),
          propuesta: lugarDe(x.propuesta),
        } satisfies SolicitudCambio;
      }),
    resumen: {
      autorizar: num(r.autorizar),
      compromisos: num(r.compromisos),
      porRevisar: num(r.por_revisar),
      presentes: lista(r.presentes).map((x) => txt(obj(x).nombre)),
    },
  };
}

/** Texto del estado de un compromiso. */
export const TEXTO_ESTADO_COMPROMISO: Record<EstadoCompromiso, string> = {
  pendiente: "Pendiente",
  cumplido: "Cumplido",
  no_cumplido: "No cumplido",
};

/** Compromisos agrupados por responsable o por fecha (vista «Compromisos»). */
export function agruparCompromisos(
  lista: readonly Compromiso[],
  por: "responsable" | "fecha",
): { clave: string; titulo: string; compromisos: Compromiso[] }[] {
  const grupos = new Map<string, Compromiso[]>();
  for (const k of lista) {
    const g = por === "responsable" ? k.responsable : k.paraFecha;
    grupos.set(g, [...(grupos.get(g) ?? []), k]);
  }
  return [...grupos.entries()]
    .sort(([a], [b]) => a.localeCompare(b, "es"))
    .map(([clave, compromisos]) => ({
      clave,
      titulo: clave,
      compromisos: [...compromisos].sort(
        (x, y) => x.paraFecha.localeCompare(y.paraFecha) || x.texto.localeCompare(y.texto, "es"),
      ),
    }));
}

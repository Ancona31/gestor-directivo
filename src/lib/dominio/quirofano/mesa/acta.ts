/**
 * El acta de la junta de la mesa (mesa-decisiones §14; 1175): la forma que guarda la base al
 * cerrar (`colegiada_actas.contenido.mesa`) y la vista previa en vivo (`app.mesa_acta_datos`).
 * Aquí se valida lo que llega (el contenido congelado puede ser viejo) y se agrupa igual para la
 * vista previa y el PDF: compromisos por servicio responsable, la semana en bloques, el resumen
 * del cierre. Sin Next ni React.
 */
import { abrevTurno, jornadaDe, TURNOS } from "./horario";
import { diaCorto } from "./textos";
import type {
  ActaMesa,
  CirugiaActa,
  CompromisoMesa,
  FueraActa,
  PresenteMesa,
  Turno,
} from "./tipos";

const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const txt = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const turnoDe = (v: unknown): Turno =>
  (TURNOS as readonly unknown[]).includes(v) ? (v as Turno) : "matutino";
const ORIGENES: readonly PresenteMesa["origen"][] = ["app", "moderador", "alta_en_junta"];
const ESTADOS: readonly CompromisoMesa["estado"][] = ["pendiente", "cumplido", "no_cumplido"];

function compromisoDe(x: unknown): CompromisoMesa {
  const k = obj(x);
  const c = k.cirugia ? obj(k.cirugia) : null;
  const p = c ? obj(c.paciente) : {};
  return {
    id: str(k.id),
    version: num(k.version),
    general: k.general === true,
    programacionId: txt(k.programacionId),
    responsableServicioHospitalId: str(k.responsableServicioHospitalId),
    responsablePersona: txt(k.responsablePersona),
    texto: str(k.texto),
    paraFecha: str(k.paraFecha),
    estado: (ESTADOS as readonly unknown[]).includes(k.estado)
      ? (k.estado as CompromisoMesa["estado"])
      : "pendiente",
    cirugia: c
      ? {
          paciente: {
            nombre: txt(p.nombre),
            iniciales: str(p.iniciales),
            edad: typeof p.edad === "number" ? p.edad : null,
            nss: txt(p.nss),
          },
          codigo: txt(c.codigo),
          complemento: str(c.complemento),
          servicioHospitalId: str(c.servicioHospitalId),
        }
      : null,
  };
}

function cirugiaDe(x: unknown): CirugiaActa {
  const c = obj(x);
  return {
    fecha: str(c.fecha),
    sala: str(c.sala),
    turno: turnoDe(c.turno),
    horario: str(c.horario),
    duracionMin: num(c.duracionMin) || undefined,
    paciente: txt(c.paciente),
    iniciales: str(c.iniciales) || undefined,
    codigo: txt(c.codigo),
    complemento: str(c.complemento),
  };
}

function fueraDe(x: unknown): FueraActa {
  const f = obj(x);
  return {
    iniciales: str(f.iniciales),
    codigo: txt(f.codigo),
    complemento: str(f.complemento),
    subidaEn: txt(f.subidaEn),
  };
}

/** El acta como la da la base (en vivo o congelada), con todo lo que falte en vacío. */
export function actaMesaDeLaBase(x: unknown): ActaMesa {
  const a = obj(x);
  const e = obj(a.encabezado);
  return {
    actaId: txt(a.actaId),
    congelada: a.congelada === true,
    encabezado: {
      hospital: str(e.hospital),
      numero: txt(e.numero),
      semana: str(e.semana),
      desde: str(e.desde),
      hasta: str(e.hasta),
      juntaEn: str(e.juntaEn),
      cerradaEn: txt(e.cerradaEn),
      zona: str(e.zona),
      moderador: txt(e.moderador),
    },
    servicios: lista(a.servicios).map((s) => {
      const y = obj(s);
      return {
        id: str(y.id),
        abreviatura: str(y.abreviatura),
        nombre: str(y.nombre),
        opera: y.opera !== false,
      };
    }),
    salas: lista(a.salas).map((s) => ({ id: str(obj(s).id), nombre: str(obj(s).nombre) })),
    asistentes: lista(a.asistentes).map((s) => {
      const y = obj(s);
      return {
        nombre: str(y.nombre),
        cargo: txt(y.cargo),
        servicio: txt(y.servicio),
        origen: (ORIGENES as readonly unknown[]).includes(y.origen)
          ? (y.origen as PresenteMesa["origen"])
          : "moderador",
      };
    }),
    compromisosPasados: lista(a.compromisosPasados).map(compromisoDe),
    cirugias: lista(a.cirugias).map((s) => {
      const y = obj(s);
      return {
        servicioHospitalId: str(y.servicioHospitalId),
        servicio: str(y.servicio),
        nombre: txt(y.nombre) ?? undefined,
        conteo: num(y.conteo),
        lista: lista(y.lista).map(cirugiaDe),
      };
    }),
    semana: lista(a.semana).map((s) => {
      const y = obj(s);
      return {
        fecha: str(y.fecha),
        salaId: str(y.salaId),
        sala: str(y.sala),
        turno: turnoDe(y.turno),
        espacio: num(y.espacio),
        turnoCompleto: y.turnoCompleto === true,
        servicio: str(y.servicio),
      };
    }),
    cesiones: lista(a.cesiones).filter((t): t is string => typeof t === "string"),
    desacuerdos: lista(a.desacuerdos).filter((t): t is string => typeof t === "string"),
    compromisosNuevos: lista(a.compromisosNuevos).map(compromisoDe),
    fuera: lista(a.fuera).map((s) => {
      const y = obj(s);
      return {
        servicioHospitalId: str(y.servicioHospitalId),
        servicio: str(y.servicio),
        nombre: txt(y.nombre) ?? undefined,
        conteo: num(y.conteo),
        lista: lista(y.lista).map(fueraDe),
      };
    }),
    firmas: lista(a.firmas).filter((t): t is string => typeof t === "string"),
  };
}

// ── Textos ──────────────────────────────────────────────────────────────────────────────────────

/** Cómo se registró cada asistente. */
export const ORIGEN_ASISTENTE: Record<PresenteMesa["origen"], string> = {
  app: "En la app",
  moderador: "Agregado por el moderador",
  alta_en_junta: "Alta en la junta",
};

export const ESTADO_COMPROMISO: Record<CompromisoMesa["estado"], string> = {
  cumplido: "Cumplido",
  no_cumplido: "No cumplido",
  pendiente: "Sin revisar",
};

/** «Sala 1 · lun 11 · TM». */
export const lugarActa = (c: Pick<CirugiaActa, "sala" | "fecha" | "turno">) =>
  [
    c.sala,
    c.fecha ? diaCorto(c.fecha) : null,
    c.fecha ? abrevTurno(c.turno, jornadaDe(c.fecha)) : null,
  ]
    .filter(Boolean)
    .join(" · ");

/** «PU · 55.04 Nefrolitotomía» de la cirugía de un compromiso (o «General»). */
export function cirugiaDeCompromiso(k: CompromisoMesa): string {
  if (!k.cirugia) return "General";
  return [
    k.cirugia.paciente.iniciales,
    [k.cirugia.codigo, k.cirugia.complemento].filter(Boolean).join(" "),
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Nombre del servicio del hospital por id (o la abreviatura, o «Otro servicio»). */
export function nombreServicio(acta: Pick<ActaMesa, "servicios">, id: string): string {
  const s = acta.servicios?.find((x) => x.id === id);
  return s?.nombre || s?.abreviatura || "Otro servicio";
}

export interface GrupoCompromisos {
  servicioHospitalId: string;
  servicio: string;
  compromisos: CompromisoMesa[];
}

/** Compromisos agrupados por servicio responsable (en el orden de los servicios del hospital). */
export function porResponsable(
  acta: Pick<ActaMesa, "servicios">,
  compromisos: CompromisoMesa[],
): GrupoCompromisos[] {
  const orden = new Map((acta.servicios ?? []).map((s, i) => [s.id, i]));
  const grupos = new Map<string, GrupoCompromisos>();
  for (const k of compromisos) {
    const id = k.responsableServicioHospitalId;
    let g = grupos.get(id);
    if (!g) {
      g = { servicioHospitalId: id, servicio: nombreServicio(acta, id), compromisos: [] };
      grupos.set(id, g);
    }
    g.compromisos.push(k);
  }
  return [...grupos.values()].sort(
    (a, b) =>
      (orden.get(a.servicioHospitalId) ?? 999) - (orden.get(b.servicioHospitalId) ?? 999) ||
      a.servicio.localeCompare(b.servicio, "es"),
  );
}

export interface ResumenCierre {
  conEspacio: number;
  compromisos: number;
  cesiones: number;
  fuera: number;
}

export function resumenCierre(acta: ActaMesa): ResumenCierre {
  return {
    conEspacio: acta.cirugias.reduce((s, x) => s + x.conteo, 0),
    compromisos: acta.compromisosNuevos.length,
    cesiones: acta.cesiones.length,
    fuera: acta.fuera.reduce((s, x) => s + x.conteo, 0),
  };
}

// ── La semana como quedó (bloques) ──────────────────────────────────────────────────────────────

export interface BloqueActa {
  servicio: string;
  completo: boolean;
}

export interface RejillaActa {
  dias: string[];
  salas: { id: string; nombre: string }[];
  /** Lo de una sala, un día y un turno (por espacio). */
  bloques(salaId: string, fecha: string, turno: Turno): BloqueActa[];
}

/**
 * La semana en bloques: filas = salas con algo esa semana (en el orden de las salas), columnas =
 * los días del rango; en cada celda los tres turnos con las siglas de cada espacio ocupado.
 */
export function rejillaActa(acta: ActaMesa): RejillaActa {
  const dias: string[] = [];
  if (acta.encabezado.desde && acta.encabezado.hasta)
    for (let f = acta.encabezado.desde; f <= acta.encabezado.hasta && dias.length < 14;) {
      dias.push(f);
      const d = new Date(`${f}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() + 1);
      f = d.toISOString().slice(0, 10);
    }
  const usadas = new Set(acta.semana.map((b) => b.salaId));
  const conocidas = (acta.salas ?? []).filter((s) => usadas.has(s.id));
  const sueltas = [...usadas]
    .filter((id) => !conocidas.some((s) => s.id === id))
    .map((id) => ({ id, nombre: acta.semana.find((b) => b.salaId === id)?.sala ?? "" }));
  const mapa = new Map<string, BloqueActa[]>();
  for (const b of [...acta.semana].sort((x, y) => x.espacio - y.espacio)) {
    const k = `${b.salaId}|${b.fecha}|${b.turno}`;
    const l = mapa.get(k) ?? [];
    l.push({ servicio: b.servicio, completo: b.turnoCompleto });
    mapa.set(k, l);
  }
  return {
    dias,
    salas: [...conocidas, ...sueltas],
    bloques: (salaId, fecha, turno) => mapa.get(`${salaId}|${fecha}|${turno}`) ?? [],
  };
}

/** Los renglones de firma: los asistentes (o los moderadores, si nadie quedó registrado). */
export function firmantes(acta: ActaMesa): { nombre: string; cargo: string | null }[] {
  if (acta.asistentes.length)
    return acta.asistentes.map((a) => ({ nombre: a.nombre, cargo: a.cargo }));
  return acta.firmas.map((n) => ({ nombre: n, cargo: "Moderador" }));
}

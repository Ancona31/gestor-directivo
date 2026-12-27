/**
 * Todas las cirugías de la semana (vista concentrada de la mesa; `app.mesa_cirugias`, 1256). La base
 * decide qué llega: al moderador, todos los servicios; a cada jefe, solo el suyo. Aquí solo se
 * filtra, se cuenta y se agrupa lo que llegó. Sin Next ni React.
 */
import { abrevTurno, jornadaDe, rotuloTurno, TURNOS } from "./horario";
import type { AlergiasQx } from "../alergias";
import type { Turno } from "./tipos";

export type EstadoLista =
  "apartada" | "propuesta" | "programada" | "por_autorizar" | "operada" | "suspendida";
export type Procedencia = "piso" | "externa" | "urgencia";

export interface CirugiaLista {
  programacionId: string;
  servicioHospitalId: string;
  fecha: string;
  salaId: string;
  sala: string;
  salaOrden: number;
  /** null: fuera de turno. */
  turno: Turno | null;
  /** «HH:MM» (el fin, con minuto 59). */
  inicio: string;
  fin: string;
  inicioMin: number;
  duracionMin: number;
  /** Marcado, o una sola que llena el turno (la regla única, `app.mesa_horas`). */
  turnoCompleto: boolean;
  paciente: {
    nombre: string | null;
    iniciales: string;
    edad: number | null;
    nss: string | null;
    agregado: string | null;
    sexo: "M" | "F" | null;
  };
  diagnostico: { codigo: string | null; texto: string };
  codigo: string | null;
  complemento: string;
  cirujano: string | null;
  /** null: el servicio no la registró («Sin dato»). */
  procedencia: Procedencia | null;
  cama: string | null;
  estado: EstadoLista;
  /** Por qué se suspendió, o qué se pide después del cierre. */
  nota: string | null;
  /** Solo en la lista de un servicio (no en la de quien modera). */
  alergias?: AlergiasQx;
}

export interface LecturaCirugias {
  lunes: string;
  alcance: "todos" | "servicio";
  servicioHospitalId: string | null;
  cirugias: CirugiaLista[];
  generadoEn: string;
}

// ── Filtros ─────────────────────────────────────────────────────────────────────────────────────

export type CampoFiltro =
  "servicio" | "fecha" | "sala" | "turno" | "cirujano" | "procedencia" | "estado";
/** «»: sin filtrar por ese campo. */
export type Filtros = Record<CampoFiltro, string>;

export const SIN_FILTROS: Filtros = {
  servicio: "",
  fecha: "",
  sala: "",
  turno: "",
  cirujano: "",
  procedencia: "",
  estado: "",
};
/** Lo que no trae el dato también se puede elegir. */
export const SIN_DATO = "-";

export const ESTADOS_LISTA: Record<EstadoLista, string> = {
  apartada: "Apartada",
  propuesta: "Propuesta",
  programada: "Programada",
  por_autorizar: "Por autorizar",
  operada: "Operada",
  suspendida: "Suspendida",
};
const ORDEN_ESTADO = Object.keys(ESTADOS_LISTA);
const PROCEDENCIAS: Record<string, string> = {
  piso: "De piso",
  externa: "Consulta externa",
  urgencia: "Urgencia",
  [SIN_DATO]: "Sin dato",
};
const ORDEN_PROCEDENCIA = Object.keys(PROCEDENCIAS);

const valorDe = (c: CirugiaLista, k: CampoFiltro): string => {
  switch (k) {
    case "servicio":
      return c.servicioHospitalId;
    case "fecha":
      return c.fecha;
    case "sala":
      return c.salaId;
    case "turno":
      return c.turno ?? SIN_DATO;
    case "cirujano":
      return c.cirujano?.trim() || SIN_DATO;
    case "procedencia":
      return c.procedencia ?? SIN_DATO;
    case "estado":
      return c.estado;
  }
};

const CAMPOS = Object.keys(SIN_FILTROS) as CampoFiltro[];

/** Las que pasan los filtros (sin mirar `menos`: para contar las opciones de ese campo). */
export const filtrar = (
  cirugias: CirugiaLista[],
  f: Filtros,
  menos?: CampoFiltro,
): CirugiaLista[] =>
  cirugias.filter((c) => CAMPOS.every((k) => k === menos || !f[k] || valorDe(c, k) === f[k]));

/** Los campos con filtro puesto, en su orden. */
export const filtrosPuestos = (f: Filtros): CampoFiltro[] => CAMPOS.filter((k) => f[k]);

export interface OpcionFiltro {
  valor: string;
  etiqueta: string;
  /** Cuántas quedarían al elegirla, con los demás filtros puestos. */
  cuantas: number;
}

/**
 * Las opciones de un campo: lo que hay en la semana (y la elegida, aunque ya no haya ninguna), con
 * cuántas quedarían. `etiquetaFecha`: cómo se escribe un día.
 */
export function opcionesDe(
  cirugias: CirugiaLista[],
  f: Filtros,
  campo: Exclude<CampoFiltro, "servicio">,
  etiquetaFecha: (fecha: string) => string,
): OpcionFiltro[] {
  const quedan = filtrar(cirugias, f, campo);
  const salas = new Map(cirugias.map((c) => [c.salaId, { nombre: c.sala, orden: c.salaOrden }]));
  const valores = [...new Set(cirugias.map((c) => valorDe(c, campo)))];
  if (f[campo] && !valores.includes(f[campo])) valores.push(f[campo]);
  const orden = (v: string): string | number => {
    if (campo === "turno") return (TURNOS as readonly string[]).indexOf(v);
    if (campo === "estado") return ORDEN_ESTADO.indexOf(v);
    if (campo === "procedencia") return ORDEN_PROCEDENCIA.indexOf(v);
    if (campo === "sala") return salas.get(v)?.orden ?? 9999;
    return v;
  };
  return valores
    .sort((a, b) => {
      // Lo que no trae el dato, al final.
      if (a === SIN_DATO || b === SIN_DATO) return a === b ? 0 : a === SIN_DATO ? 1 : -1;
      const [x, y] = [orden(a), orden(b)];
      return typeof x === "number" && typeof y === "number"
        ? x - y
        : String(x).localeCompare(String(y), "es");
    })
    .map((valor) => ({
      valor,
      etiqueta: etiquetaDe(campo, valor, salas.get(valor)?.nombre, etiquetaFecha),
      cuantas: quedan.filter((c) => valorDe(c, campo) === valor).length,
    }));
}

function etiquetaDe(
  campo: CampoFiltro,
  valor: string,
  sala: string | undefined,
  etiquetaFecha: (fecha: string) => string,
): string {
  switch (campo) {
    case "fecha":
      return etiquetaFecha(valor);
    case "sala":
      return sala ?? "Sala";
    case "turno":
      return valor === SIN_DATO ? "Fuera de turno" : rotuloTurno(valor as Turno, "entre_semana");
    case "cirujano":
      return valor === SIN_DATO ? "Sin asignar" : valor;
    case "procedencia":
      return PROCEDENCIAS[valor] ?? valor;
    case "estado":
      return ESTADOS_LISTA[valor as EstadoLista] ?? valor;
    default:
      return valor;
  }
}

// ── Textos ──────────────────────────────────────────────────────────────────────────────────────

/** «TM» (o «Mañana» en fin de semana), «Fuera de turno». */
export const turnoCorto = (c: Pick<CirugiaLista, "turno" | "fecha">) =>
  c.turno ? abrevTurno(c.turno, jornadaDe(c.fecha)) : "Fuera de turno";
/** «matutino» (o «mañana»). */
export const turnoLargo = (c: Pick<CirugiaLista, "turno" | "fecha">) =>
  c.turno ? rotuloTurno(c.turno, jornadaDe(c.fecha)).toLowerCase() : "fuera de turno";

/** «Piso, 302» · «Externa» · «Urgencia, 304» · «Sin dato» (en la lista). */
export function procedenciaCorta(c: Pick<CirugiaLista, "procedencia" | "cama">): string {
  if (!c.procedencia) return "Sin dato";
  if (c.procedencia === "externa") return "Externa";
  const base = c.procedencia === "piso" ? "Piso" : "Urgencia";
  return c.cama ? `${base}, ${c.cama}` : base;
}
/** «De piso, cama 302» · «Consulta externa» · «Sin dato» (en el detalle). */
export function procedenciaLarga(c: Pick<CirugiaLista, "procedencia" | "cama">): string {
  const base = PROCEDENCIAS[c.procedencia ?? SIN_DATO];
  return c.cama && c.procedencia && c.procedencia !== "externa" ? `${base}, cama ${c.cama}` : base;
}

/** «14 de piso, 20 de consulta externa» (solo lo que hay). */
export function resumenProcedencia(cirugias: CirugiaLista[]): string {
  const n = (v: string) => cirugias.filter((c) => (c.procedencia ?? SIN_DATO) === v).length;
  const partes: [number, string][] = [
    [n("piso"), "de piso"],
    [n("externa"), "de consulta externa"],
    [n("urgencia"), "de urgencia"],
    [n(SIN_DATO), "sin dato de procedencia"],
  ];
  return partes
    .filter(([k]) => k > 0)
    .map(([k, t]) => `${k} ${t}`)
    .join(", ");
}

// ── Grupos ──────────────────────────────────────────────────────────────────────────────────────

export interface GrupoLista {
  /** El id del servicio (moderador) o la fecha (jefe). */
  clave: string;
  cirugias: CirugiaLista[];
  suspendidas: number;
}

function agrupar(
  cirugias: CirugiaLista[],
  clave: (c: CirugiaLista) => string,
  orden: string[],
): GrupoLista[] {
  const grupos = new Map<string, CirugiaLista[]>(orden.map((k) => [k, []]));
  // Ya vienen por día y hora: agrupar conserva el orden.
  for (const c of cirugias) {
    const k = clave(c);
    const g = grupos.get(k);
    if (g) g.push(c);
    else grupos.set(k, [c]);
  }
  return [...grupos]
    .filter(([, l]) => l.length > 0)
    .map(([k, l]) => ({
      clave: k,
      cirugias: l,
      suspendidas: l.filter((c) => c.estado === "suspendida").length,
    }));
}

/** Por servicio, en el orden de los servicios del hospital (moderador). */
export const porServicio = (cirugias: CirugiaLista[], servicios: { id: string }[]) =>
  agrupar(
    cirugias,
    (c) => c.servicioHospitalId,
    servicios.map((s) => s.id),
  );
/** Por día (jefe). */
export const porDia = (cirugias: CirugiaLista[]) => agrupar(cirugias, (c) => c.fecha, []);

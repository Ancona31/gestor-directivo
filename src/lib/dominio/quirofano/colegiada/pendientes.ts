/**
 * Las cirugías pendientes de programar del médico de la colegiada (E4K; maqueta aceptada por Ángel
 * el 17-dic-2026, «Mis cirugías, colegiada»; base 1121). Lógica pura: la forma que llega de la
 * base, el orden de la lista, el color de los días de espera y la pista del agregado (las mismas
 * reglas y mensajes que el ingreso de Piso: `validarAgregado`, `edadAproximada`; «No coincide con
 * el formato 1M1990OR.»). El NSS sigue la regla única de Quirófano (`../nss.ts`).
 */

import { edadAproximada, validarAgregado } from "../../agregado";
import { textoParaMostrar } from "../cie";
import { esTipoSangre, type Sangre } from "../sangre";
import type { TurnoQuirurgico } from "../tiempo";
import { ocupadasDe, ventanaDe, type TableroColegiado } from "./tablero";

export interface PendienteColegiada {
  id: string;
  version: number;
  servicioHospitalId: string;
  paciente: string;
  nss: string;
  agregado: string;
  edad: number;
  diagnosticoCie10: string;
  /** Nombre del catálogo del código (se obtiene por el código; no se guarda en la pendiente). */
  diagnosticoCatalogo: string;
  /** El complemento del médico (lo guardado; puede ir vacío). */
  diagnosticoComplemento: string;
  /** Lo que se muestra junto al código: el complemento o, sin él, el nombre del catálogo. */
  diagnostico: string;
  procedimientoCie9: string;
  procedimientoCatalogo: string;
  procedimientoComplemento: string;
  procedimiento: string;
  cirujano: string;
  duracionMin: number;
  material: boolean;
  materialTexto: string | null;
  sangre: Sangre | null;
  /** Ya se pidió al moderador (tras el cierre): espera su respuesta. */
  solicitada: boolean;
  /** Días esperando fecha (desde que se anotó, en el día de la unidad). */
  dias: number;
  anotadaEn: string;
  anotadaPor: string | null;
}

/** Una cirugía del servicio ya en el tablero colegiado (de hoy en adelante). */
export interface CirugiaEnTablero {
  programacionId: string;
  version: number;
  fecha: string;
  inicioMin: number;
  duracionMin: number;
  sala: string;
  estado: "programada" | "propuesta" | string;
  tramo: "propio" | "colegiada" | "disponible" | "ajeno" | "sin_turno" | string;
  paciente: string;
  edad: number | null;
  diagnosticoCie10: string;
  /** El complemento o, sin él, el nombre del catálogo (la base lo resuelve). */
  diagnostico: string;
  procedimientoCie9: string;
  procedimiento: string;
  pendienteId: string | null;
}

export interface ServicioDelHospital {
  id: string;
  nombre: string;
  abreviatura: string;
  color: number;
}

export interface MisPendientes {
  hoy: string;
  servicio: ServicioDelHospital | null;
  anotadasHoy: number;
  pendientes: PendienteColegiada[];
  enTablero: CirugiaEnTablero[];
}

export interface PendientesDeServicio {
  servicio: ServicioDelHospital;
  pendientes: PendienteColegiada[];
}

type Fila = Record<string, unknown>;
const txt = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

function servicioDeLaBase(v: unknown): ServicioDelHospital | null {
  if (!v || typeof v !== "object") return null;
  const s = v as Fila;
  if (!txt(s.id)) return null;
  return {
    id: txt(s.id),
    nombre: txt(s.nombre),
    abreviatura: txt(s.abreviatura),
    color: num(s.color),
  };
}

export function pendienteDeLaBase(v: unknown): PendienteColegiada | null {
  if (!v || typeof v !== "object") return null;
  const p = v as Fila;
  if (!txt(p.id)) return null;
  const s = p.sangre as Fila | null;
  const tipo = s ? txt(s.tipo) : "";
  return {
    id: txt(p.id),
    version: num(p.version) || 1,
    servicioHospitalId: txt(p.servicio_hospital_id),
    paciente: txt(p.paciente),
    nss: txt(p.nss),
    agregado: txt(p.agregado),
    edad: num(p.edad),
    diagnosticoCie10: txt(p.diagnostico_cie10),
    diagnosticoCatalogo: txt(p.diagnostico_catalogo),
    // La base manda el complemento en «diagnostico»/«procedimiento» (1121) y el nombre del
    // catálogo aparte.
    diagnosticoComplemento: txt(p.diagnostico),
    diagnostico: textoParaMostrar(txt(p.diagnostico), txt(p.diagnostico_catalogo)),
    procedimientoCie9: txt(p.procedimiento_cie9),
    procedimientoCatalogo: txt(p.procedimiento_catalogo),
    procedimientoComplemento: txt(p.procedimiento),
    procedimiento: textoParaMostrar(txt(p.procedimiento), txt(p.procedimiento_catalogo)),
    cirujano: txt(p.cirujano),
    duracionMin: num(p.duracion_min),
    material: p.material === true,
    materialTexto: txt(p.material_texto) || null,
    sangre: s && esTipoSangre(tipo) ? { paquetes: num(s.paquetes), tipo } : null,
    solicitada: p.solicitada === true,
    dias: num(p.dias),
    anotadaEn: txt(p.anotada_en),
    anotadaPor: txt(p.anotada_por) || null,
  };
}

function cirugiaEnTableroDeLaBase(v: unknown): CirugiaEnTablero | null {
  if (!v || typeof v !== "object") return null;
  const c = v as Fila;
  if (!txt(c.programacion_id)) return null;
  return {
    programacionId: txt(c.programacion_id),
    version: num(c.version) || 1,
    fecha: txt(c.fecha),
    inicioMin: num(c.inicio_min),
    duracionMin: num(c.duracion_min),
    sala: txt(c.sala),
    estado: txt(c.estado),
    tramo: txt(c.tramo),
    paciente: txt(c.paciente),
    edad: typeof c.edad === "number" ? c.edad : null,
    diagnosticoCie10: txt(c.diagnostico_cie10),
    diagnostico: txt(c.diagnostico),
    procedimientoCie9: txt(c.procedimiento_cie9),
    procedimiento: txt(c.procedimiento),
    pendienteId: txt(c.pendiente_id) || null,
  };
}

const lista = <T>(v: unknown, f: (x: unknown) => T | null): T[] =>
  Array.isArray(v) ? v.map(f).filter((x): x is T => x !== null) : [];

export function misPendientesDeLaBase(v: unknown): MisPendientes {
  const d = (v && typeof v === "object" ? v : {}) as Fila;
  return {
    hoy: txt(d.hoy),
    servicio: servicioDeLaBase(d.servicio),
    anotadasHoy: num(d.anotadas_hoy),
    pendientes: lista(d.pendientes, pendienteDeLaBase),
    enTablero: lista(d.en_tablero, cirugiaEnTableroDeLaBase),
  };
}

export function pendientesDeTodosDeLaBase(v: unknown): PendientesDeServicio[] {
  return lista(v, (x) => {
    const g = (x && typeof x === "object" ? x : {}) as Fila;
    const servicio = servicioDeLaBase(g.servicio);
    return servicio ? { servicio, pendientes: lista(g.pendientes, pendienteDeLaBase) } : null;
  });
}

/* ── La lista ─────────────────────────────────────────────────────────────── */

export type OrdenPendientes = "dias" | "recientes" | "largas";

export const ORDENES_PENDIENTES: readonly { valor: OrdenPendientes; etiqueta: string }[] = [
  { valor: "dias", etiqueta: "Más días esperando" },
  { valor: "recientes", etiqueta: "Más recientes" },
  { valor: "largas", etiqueta: "Más largas" },
];

export function ordenarPendientes(
  l: readonly PendienteColegiada[],
  orden: OrdenPendientes,
): PendienteColegiada[] {
  const x = [...l];
  const desempate = (a: PendienteColegiada, b: PendienteColegiada) =>
    a.anotadaEn.localeCompare(b.anotadaEn) || a.id.localeCompare(b.id);
  if (orden === "dias") x.sort((a, b) => b.dias - a.dias || desempate(a, b));
  else if (orden === "recientes") x.sort((a, b) => a.dias - b.dias || desempate(b, a));
  else x.sort((a, b) => b.duracionMin - a.duracionMin || desempate(a, b));
  return x;
}

/** El color de los días de espera: más de 30 rojo, de 15 a 30 naranja, menos sin color. */
export function tonoDias(dias: number): "rojo" | "naranja" | null {
  return dias > 30 ? "rojo" : dias >= 15 ? "naranja" : null;
}

export const textoDias = (d: number) => `${d} ${d === 1 ? "día" : "días"}`;

/* ── Identidad: NSS y agregado (las reglas de Piso) ───────────────────────── */

export type TonoPista = "ok" | "error" | null;

// El NSS sigue la regla única de Quirófano: lib/dominio/quirofano/nss.ts.

/** Mayúsculas, sin espacios ni guiones; a lo más 8. */
export const limpiarAgregado = (s: string) => s.replace(/[\s-]/g, "").toUpperCase().slice(0, 8);

/** ¿Algún tramo del agregado ya no puede ser correcto mientras se escribe? (como Piso) */
function tramoMalo(s: string, anioActual: number): boolean {
  const t = s.toUpperCase();
  const a = t[0] ?? "";
  const b = t[1] ?? "";
  const y = t.slice(2, 6);
  const z = t.slice(6, 8);
  if (a && !/[1-6]/.test(a)) return true;
  if (b && !/[MF]/.test(b)) return true;
  if (y.length === 4 && (!/^\d{4}$/.test(y) || +y < 1900 || +y > anioActual)) return true;
  if (y && y.length < 4 && !/^\d+$/.test(y)) return true;
  if (z.length === 2 && !/^(OR|ES|PE)$/.test(z)) return true;
  if (z.length === 1 && !/^[OEP]$/.test(z)) return true;
  return false;
}

/**
 * La pista del agregado de Piso: válido → «Mujer · nació en 1990 · 36 años aprox.» y la edad;
 * con los 8 o un tramo imposible → «No coincide con el formato 1M1990OR.».
 */
export function pistaAgregado(
  agregado: string,
  hoy: string,
): { tono: TonoPista; texto: string | null; edad: number | null } {
  const anio = Number(hoy.slice(0, 4));
  const v = validarAgregado(agregado, anio);
  if (v.valido) {
    const edad = edadAproximada(v.anioNacimiento, hoy);
    return {
      tono: "ok",
      texto: `${v.sexo === "F" ? "Mujer" : "Hombre"} · nació en ${v.anioNacimiento} · ${edad} años aprox.`,
      edad,
    };
  }
  if (agregado.length >= 8 || tramoMalo(agregado, anio))
    return { tono: "error", texto: "No coincide con el formato 1M1990OR.", edad: null };
  return { tono: null, texto: null, edad: null };
}

export const agregadoValido = (agregado: string, hoy: string) =>
  validarAgregado(agregado, Number(hoy.slice(0, 4))).valido;

/* ── Elegir la hora al programar ─────────────────────────────────────────── */

export interface HoraPosible {
  inicio: number;
  /** Menos tiempo de preparación de sala antes o después; termina después del turno. */
  avisos: ("preparacion" | "turno")[];
}

/**
 * Las horas de inicio (cada 15 minutos, dentro del turno) en que esa duración cabe sin encimarse
 * con nada de la sala (de cualquier servicio). Poca preparación y pasarse del turno solo avisan,
 * como en la base (regla de oro: lo único que bloquea es encimarse).
 */
export function horasPosibles(
  t: Pick<TableroColegiado, "cirugias" | "turnos" | "preparacionMin">,
  salaId: string,
  fecha: string,
  turno: TurnoQuirurgico,
  duracionMin: number,
): HoraPosible[] {
  const v = ventanaDe(t, turno);
  if (!v || duracionMin <= 0) return [];
  const ocupadas = ocupadasDe(t, salaId, fecha);
  const out: HoraPosible[] = [];
  for (let m = v.inicio; m < v.fin; m += 15) {
    const fin = m + duracionMin;
    if (ocupadas.some((o) => m < o.fin && o.inicio < fin)) continue;
    const avisos: HoraPosible["avisos"] = [];
    const cerca = ocupadas.some(
      (o) =>
        (o.fin <= m && m - o.fin < t.preparacionMin) ||
        (o.inicio >= fin && o.inicio - fin < t.preparacionMin),
    );
    if (cerca) avisos.push("preparacion");
    if (fin > v.fin) avisos.push("turno");
    out.push({ inicio: m, avisos });
  }
  return out;
}

/**
 * La hora que se propone: la pedida (donde se soltó) si cabe sin avisos; si no, la primera sin
 * avisos desde ahí; si no, la primera sin avisos del turno (el primer momento libre con su
 * preparación); si no, la pedida o la primera que cabe.
 */
export function horaPropuesta(
  horas: readonly HoraPosible[],
  pedida?: number | null,
): number | null {
  if (!horas.length) return null;
  const limpia = (h: HoraPosible) => !h.avisos.length;
  if (pedida != null) {
    const despues = horas.find((h) => h.inicio >= pedida && limpia(h));
    if (despues) return despues.inicio;
  }
  const primera = horas.find(limpia);
  if (primera) return primera.inicio;
  if (pedida != null && horas.some((h) => h.inicio === pedida)) return pedida;
  return horas[0].inicio;
}

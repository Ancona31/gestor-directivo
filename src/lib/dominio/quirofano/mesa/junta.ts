/**
 * La junta en la mesa (P3; mesa-decisiones.md §9–§11): compromisos (agrupar, filtrar, contar por
 * cirugía, su lugar en texto), la junta pasada y los presentes (los tres grupos de la hoja). Puro:
 * sin red ni Next; lo usan las pantallas y las pruebas.
 */
import { paredEnZona } from "@/lib/dominio/fechas";
import { abrevTurno, jornadaDe } from "./horario";
import { diaCorto } from "./textos";
import type {
  CompromisoMesa,
  ItemCola,
  LecturaMesa,
  PresenteMesa,
  ServicioMesa,
  Turno,
} from "./tipos";

/** Los compromisos de un toque (maqueta v6): con el servicio elegido, un toque lo guarda. */
export const RAPIDOS_COMPROMISO = [
  "Sangre disponible",
  "Material listo",
  "Cama de terapia",
  "Equipo",
  "Personal",
] as const;

export const TEXTO_MAX_COMPROMISO = 200;

/** El lugar de la cirugía de un compromiso (1170: `mesa_compromiso_json` lo trae). */
export interface LugarCompromiso {
  salaId?: string | null;
  sala?: string | null;
  fecha?: string | null;
  turno?: Turno | null;
  espacio?: number | null;
  turnoCompleto?: boolean | null;
  liberada?: boolean | null;
}

/** Un compromiso tal como lo devuelve la base desde 1170 (su cirugía con su lugar). */
export type CompromisoJunta = Omit<CompromisoMesa, "cirugia"> & {
  cirugia: (NonNullable<CompromisoMesa["cirugia"]> & LugarCompromiso) | null;
};

export interface JuntaPasada {
  cicloId: string | null;
  anterior: { id: string; desde: string; hasta: string; cerradaEn: string } | null;
  /** Lo que sigue en la cola y ya estaba cuando se cerró la junta anterior. */
  fuera: ItemCola[];
}

export const ESTADO_COMPROMISO: Record<CompromisoMesa["estado"], string> = {
  pendiente: "Por revisar",
  cumplido: "Cumplido",
  no_cumplido: "No cumplido",
};

/** «Sala 4 · lun 4 · TM» (y «· turno completo»); nulo si no tiene lugar. */
export function lugarDeCompromiso(k: Pick<CompromisoJunta, "cirugia">): string | null {
  const c = k.cirugia;
  if (!c?.sala || !c.fecha) return null;
  const partes = [c.sala, diaCorto(c.fecha)];
  if (c.turno) partes.push(abrevTurno(c.turno, jornadaDe(c.fecha)));
  if (c.turnoCompleto) partes.push("turno completo");
  return partes.join(" · ");
}

/** Los servicios del hospital que responden compromisos, en el orden de la lectura. */
export function serviciosDeApoyo(servicios: ServicioMesa[]): ServicioMesa[] {
  return servicios.filter((s) => s.respondeCompromisos);
}

export interface GrupoCompromisos<T extends CompromisoMesa | CompromisoJunta> {
  servicioId: string;
  servicio: ServicioMesa | null;
  compromisos: T[];
}

/**
 * Por servicio responsable: primero los de apoyo en su orden, luego cualquier otro (un servicio que
 * dejó de responder conserva lo ya levantado). Dentro, por fecha y texto.
 */
export function agruparPorResponsable<T extends CompromisoMesa | CompromisoJunta>(
  lista: T[],
  servicios: ServicioMesa[],
): GrupoCompromisos<T>[] {
  const porId = new Map(servicios.map((s) => [s.id, s]));
  const orden = new Map(servicios.map((s, i) => [s.id, i]));
  const grupos = new Map<string, T[]>();
  for (const k of lista) {
    const g = grupos.get(k.responsableServicioHospitalId) ?? [];
    g.push(k);
    grupos.set(k.responsableServicioHospitalId, g);
  }
  return [...grupos.entries()]
    .sort(([a], [b]) => (orden.get(a) ?? 1e6) - (orden.get(b) ?? 1e6) || a.localeCompare(b))
    .map(([servicioId, compromisos]) => ({
      servicioId,
      servicio: porId.get(servicioId) ?? null,
      compromisos: [...compromisos].sort(
        (x, y) => x.paraFecha.localeCompare(y.paraFecha) || x.texto.localeCompare(y.texto, "es"),
      ),
    }));
}

export interface FiltroCompromisos {
  /** Servicio responsable (de apoyo). */
  responsable?: string | null;
  /** Servicio quirúrgico de la cirugía (los generales no tienen). */
  quirurgico?: string | null;
}

export function filtrarCompromisos<T extends CompromisoMesa | CompromisoJunta>(
  lista: T[],
  f: FiltroCompromisos,
): T[] {
  return lista.filter(
    (k) =>
      (!f.responsable || k.responsableServicioHospitalId === f.responsable) &&
      (!f.quirurgico || k.cirugia?.servicioHospitalId === f.quirurgico),
  );
}

/** Cuántos hay por clave (servicio responsable o quirúrgico). */
export function contarPor<T extends CompromisoMesa | CompromisoJunta>(
  lista: T[],
  clave: (k: T) => string | null | undefined,
): Map<string, number> {
  const m = new Map<string, number>();
  for (const k of lista) {
    const c = clave(k);
    if (c) m.set(c, (m.get(c) ?? 0) + 1);
  }
  return m;
}

/** Compromisos por cirugía (programación), sin repetir uno que venga en dos listas. */
export function compromisosPorCirugia(
  ...listas: (CompromisoMesa | CompromisoJunta)[][]
): Map<string, number> {
  const vistos = new Set<string>();
  const m = new Map<string, number>();
  for (const lista of listas)
    for (const k of lista) {
      if (vistos.has(k.id) || !k.programacionId) continue;
      vistos.add(k.id);
      m.set(k.programacionId, (m.get(k.programacionId) ?? 0) + 1);
    }
  return m;
}

/** «2 de 6 revisados». */
export function revisados(lista: CompromisoMesa[]): { hechos: number; total: number } {
  return { hechos: lista.filter((k) => k.estado !== "pendiente").length, total: lista.length };
}

/** El moderador levanta compromisos mientras la junta de la semana siga viva (no cerrada). */
export function puedeLevantar(lectura: Pick<LecturaMesa, "rol" | "fase">): boolean {
  return lectura.rol === "moderador" && lectura.fase !== "cerrada" && lectura.fase !== "sin_ciclo";
}

/**
 * Los días que ofrece «Para cuándo»: los de la semana de la lectura y, si la cirugía es de otra, su
 * día. Por omisión, el de la cirugía; sin cirugía, el primero de la semana que no haya pasado.
 */
export function diasParaCompromiso(
  dias: string[],
  fechaCirugia: string | null,
  hoy: string,
): { dias: string[]; porOmision: string } {
  const todos = [...dias];
  if (fechaCirugia && !todos.includes(fechaCirugia)) todos.push(fechaCirugia);
  todos.sort();
  const porOmision = fechaCirugia ?? todos.find((d) => d >= hoy) ?? todos[todos.length - 1] ?? hoy;
  return { dias: todos, porOmision };
}

// ── Presentes ─────────────────────────────────────────────────────────────────

export interface GruposPresentes {
  /** Entraron con su cuenta o PIN durante la junta: se marcan solos, con hora. */
  enApp: PresenteMesa[];
  /** Del directorio o con un alta en la junta. */
  agregados: PresenteMesa[];
  /** Quitados por el moderador (no vuelven solos). */
  quitados: PresenteMesa[];
}

export function gruposPresentes(lista: PresenteMesa[]): GruposPresentes {
  const porHora = (a: PresenteMesa, b: PresenteMesa) =>
    (a.hora ?? "").localeCompare(b.hora ?? "") || a.nombre.localeCompare(b.nombre, "es");
  return {
    enApp: lista.filter((p) => p.presente && p.origen === "app").sort(porHora),
    agregados: lista.filter((p) => p.presente && p.origen !== "app").sort(porHora),
    quitados: lista.filter((p) => !p.presente).sort(porHora),
  };
}

/** «11:56» de un instante, en la hora de la unidad (sin zona: la de fábrica). */
export function horaCorta(iso: string | null | undefined, zona?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : paredEnZona(d, zona).slice(11, 16);
}

const TITULOS = /^(dra?|enf|lic|q\.?\s*f\.?\s*b|ing|mtr[oa]|psic)\.?\s+/i;

/** «RK» de «Dr. Raúl Kú» (sin el título; dos letras). */
export function inicialesDe(nombre: string): string {
  const limpio = nombre.trim().replace(TITULOS, "");
  const palabras = limpio.split(/\s+/).filter(Boolean);
  const letras = palabras
    .slice(0, 2)
    .map((p) => p[0])
    .join("");
  return (letras || "?").toUpperCase();
}

/** Busca en el directorio por nombre, cargo o servicio (sin acentos ni mayúsculas). */
export function coincide(texto: string, ...campos: (string | null | undefined)[]): boolean {
  const q = sinAcentos(texto.trim());
  if (!q) return true;
  const h = sinAcentos(campos.filter(Boolean).join(" "));
  return q.split(/\s+/).every((p) => h.includes(p));
}

export function sinAcentos(t: string): string {
  return t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

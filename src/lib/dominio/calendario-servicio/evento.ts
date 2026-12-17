/**
 * El «evento» del Calendario del servicio (tablero del jefe, acomodo «Híbrido»): cirugías, guardia,
 * salidas, ausencias, la junta de la colegiada, festivos, plazos y fin de rotación son el mismo
 * objeto. La pantalla pinta eventos, nunca cirugías: una sola pastilla y una sola burbuja.
 *
 * Cimiento de la Agenda del servicio (aún no existe): cuando haya sesiones académicas, clases o
 * juntas de jefes guardadas, basta con una fuente más que devuelva `EventoCalendario[]` y se
 * agrega a `juntarEventos`; la pantalla no cambia. Esos tipos ya están previstos aquí, sin fuente
 * (no se pintan ni se inventan).
 *
 * Puro: sin React, red ni zona del navegador. Fechas «AAAA-MM-DD» de la unidad; horas en minutos
 * desde las 00:00 de ese día.
 */
import { diasEntre, esFinDeSemana, sumarDias } from "../quirofano/dia";

// ── Decisiones por defecto (las de la maqueta; Ángel aún no las confirma: cámbialas aquí) ──────────

/** Días que muestra la tira de próximos días (sin contar hoy). */
export const DIAS_TIRA = 14;
/** La línea de hoy va de esta hora a la de cierre (horas enteras). */
export const HORA_INICIO_LINEA = 7;
export const HORA_FIN_LINEA = 17;
/**
 * Suspendidas y canceladas visibles (tachadas en su día y en «Pide tu decisión»): de hoy y de
 * los N−1 días anteriores. 2 = hoy y ayer.
 */
export const DIAS_SUSPENDIDAS_VISIBLES = 2;
/** «Terminan rotación» (Administrativo): residentes cuyo fin de rotación cae en estos días. */
export const DIAS_AVISO_FIN_ROTACION = 15;
/** Duración que se le da a una urgencia sin hora de cierre en la línea de hoy. */
export const MINUTOS_URGENCIA_SIN_CIERRE = 60;

// ── El tipo ────────────────────────────────────────────────────────────────────────────────────

export type TipoEvento =
  // Con fuente hoy
  | "cirugia"
  | "cirugias_del_dia"
  | "urgencia"
  | "guardia"
  | "guardia_sin_entregar"
  | "salida"
  | "ausencia"
  | "junta_colegiada"
  | "festivo"
  | "plazo"
  | "fin_rotacion"
  | "aviso"
  // Agenda del servicio: previstos, sin fuente todavía (no se pintan ni se inventan)
  | "sesion_academica"
  | "clase"
  | "junta_jefes";

/** Los tipos de la Agenda del servicio que aún no tienen de dónde salir. */
export const TIPOS_SIN_FUENTE: readonly TipoEvento[] = ["sesion_academica", "clase", "junta_jefes"];

/** De qué bloque sale el evento (y a qué pantalla lleva su enlace). */
export type OrigenEvento = "quirofano" | "piso" | "administrativo" | "guardias" | "agenda";

/** Cómo se ve: decide el color de la pastilla y el rótulo de la burbuja. */
export type EstadoEvento =
  | "realizada"
  | "programada"
  | "suspendida"
  | "cancelada"
  | "urgencia"
  | "publicada"
  | "tentativa"
  | "sin_publicar"
  | "alta"
  | "prealta"
  | "detenida"
  | "guardia"
  | "ausencia"
  | "reunion"
  | "festivo"
  | "plazo"
  | "alerta";

/** Dónde va en «Hoy por hora». */
export type CarrilHoy = "todo_el_dia" | "servicio" | "sala" | "colegiada" | "urgencias" | "salen";

/** Fila de la tira de próximos días. */
export type FilaTira = "cirugias" | "avisos" | "eventos";

export interface BurbujaEvento {
  /** «Cirugía», «Ausencia», «Junta»… (pastilla de color de la burbuja). */
  rotulo: string;
  /** «Sala 1 · 07:30–09:30», «17 al 19 dic». */
  lugar: string;
  titulo: string;
  /** Renglones bajo el título (texto llano). */
  lineas: string[];
  /** «Motivo», «Causa», «Falta», «Material»… resaltado aparte. */
  nota?: { rotulo: string; texto: string; tono?: "naranja" | "neutro" } | null;
  /** El dato solo lo ve el jefe (el motivo de una ausencia). */
  soloTu?: boolean;
}

export interface EventoCalendario {
  /** Único en toda la lista (prefijo de la fuente + id del dato). */
  id: string;
  tipo: TipoEvento;
  origen: OrigenEvento;
  /** Primer día (AAAA-MM-DD). */
  dia: string;
  /** Último día (igual a `dia` si es de un solo día). */
  hasta: string;
  /** Minutos desde las 00:00 de `dia`; null = todo el día. */
  hora: { inicio: number; fin: number } | null;
  estado: EstadoEvento;
  /** Texto corto de la pastilla. */
  etiqueta: string;
  /** Texto accesible de la pastilla (qué es y cuándo). */
  rotulo: string;
  /** Suspendida o cancelada: se ve tachada en su día. */
  tachado?: boolean;
  /** Carril de «Hoy por hora» (y nombre de la sala cuando el carril es «sala» o «colegiada»). */
  carril?: CarrilHoy;
  sala?: string;
  /** Fila de la tira de próximos días; sin ella no se pinta en la tira. */
  fila?: FilaTira;
  burbuja: BurbujaEvento;
  /** «Abrir en Quirófano»: la pantalla real del dato. */
  enlace: { href: string; texto: string } | null;
}

// ── Juntar y ordenar ────────────────────────────────────────────────────────────────────────────

/** Orden dentro de un mismo momento: lo de todo el día primero, luego por tipo. */
const ORDEN_TIPO: Record<TipoEvento, number> = {
  guardia: 0,
  guardia_sin_entregar: 1,
  festivo: 2,
  cirugias_del_dia: 3,
  aviso: 4,
  ausencia: 5,
  fin_rotacion: 6,
  plazo: 7,
  junta_colegiada: 8,
  junta_jefes: 9,
  sesion_academica: 10,
  clase: 11,
  cirugia: 12,
  urgencia: 13,
  salida: 14,
};

export function compararEventos(a: EventoCalendario, b: EventoCalendario): number {
  if (a.dia !== b.dia) return a.dia < b.dia ? -1 : 1;
  // Todo el día antes que lo que tiene hora.
  if (!a.hora !== !b.hora) return a.hora ? 1 : -1;
  if (a.hora && b.hora && a.hora.inicio !== b.hora.inicio) return a.hora.inicio - b.hora.inicio;
  const t = ORDEN_TIPO[a.tipo] - ORDEN_TIPO[b.tipo];
  if (t) return t;
  // El de más días primero (la barra larga arriba); luego el id, para que el orden sea estable.
  if (a.hasta !== b.hasta) return a.hasta > b.hasta ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Junta en una sola lista ordenada lo que dan las fuentes. Una fuente nueva (la Agenda del
 * servicio, cuando exista) es una lista más. Un id repetido se queda con el primero. Los tipos sin
 * fuente nunca llegan aquí desde las fuentes de hoy; si llegaran sin datos, se descartan igual que
 * cualquier evento sin día válido.
 */
export function juntarEventos(
  ...fuentes: readonly (readonly EventoCalendario[] | null | undefined)[]
): EventoCalendario[] {
  const vistos = new Set<string>();
  const todos: EventoCalendario[] = [];
  for (const f of fuentes)
    for (const e of f ?? []) {
      if (vistos.has(e.id) || !FECHA.test(e.dia) || !FECHA.test(e.hasta) || e.hasta < e.dia)
        continue;
      vistos.add(e.id);
      todos.push(e);
    }
  return todos.sort(compararEventos);
}

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** ¿El evento toca ese día? */
export function tocaElDia(e: EventoCalendario, dia: string): boolean {
  return e.dia <= dia && dia <= e.hasta;
}

// ── Hoy por hora ────────────────────────────────────────────────────────────────────────────────

export interface CarrilDeHoy {
  clave: string;
  carril: CarrilHoy;
  titulo: string;
  subtitulo?: string;
  eventos: EventoCalendario[];
}

export interface Hoy {
  todoElDia: EventoCalendario[];
  /** «Servicio», las salas, la colegiada (una por sala) y «Urgencias», en ese orden. */
  carriles: CarrilDeHoy[];
  salen: EventoCalendario[];
}

/**
 * Lo de hoy, por carril. `salas` da el orden y los carriles fijos de las salas del servicio (aunque
 * estén vacías); «Servicio» y «Urgencias» siempre salen; la colegiada, solo si hay algo en ella.
 */
export function eventosDeHoy(
  eventos: readonly EventoCalendario[],
  hoy: string,
  salas: readonly string[] = [],
): Hoy {
  const deHoy = eventos.filter((e) => tocaElDia(e, hoy));
  const todoElDia = deHoy.filter((e) => e.carril === "todo_el_dia" || (!e.carril && !e.hora));
  const salen = deHoy.filter((e) => e.carril === "salen");
  const carriles: CarrilDeHoy[] = [
    {
      clave: "servicio",
      carril: "servicio",
      titulo: "Servicio",
      eventos: deHoy.filter((e) => e.carril === "servicio" && e.hora),
    },
  ];
  const nombres = [...salas];
  for (const e of deHoy)
    if (e.carril === "sala" && e.sala && !nombres.includes(e.sala)) nombres.push(e.sala);
  for (const s of nombres)
    carriles.push({
      clave: `sala:${s}`,
      carril: "sala",
      titulo: s,
      eventos: deHoy.filter((e) => e.carril === "sala" && e.sala === s),
    });
  const colegiadas = [
    ...new Set(deHoy.filter((e) => e.carril === "colegiada").map((e) => e.sala ?? "")),
  ];
  for (const s of colegiadas)
    carriles.push({
      clave: `colegiada:${s}`,
      carril: "colegiada",
      titulo: "Colegiada",
      subtitulo: s || undefined,
      eventos: deHoy.filter((e) => e.carril === "colegiada" && (e.sala ?? "") === s),
    });
  carriles.push({
    clave: "urgencias",
    carril: "urgencias",
    titulo: "Urgencias",
    subtitulo: "de la guardia",
    eventos: deHoy.filter((e) => e.carril === "urgencias"),
  });
  return { todoElDia, carriles, salen };
}

/** Posición en la línea (0–100 %) de un minuto del día, recortada a 07:00–17:00. */
export function posicionEnLinea(
  minuto: number,
  inicio = HORA_INICIO_LINEA,
  fin = HORA_FIN_LINEA,
): number {
  const a = inicio * 60;
  const b = fin * 60;
  return Math.max(0, Math.min(100, ((minuto - a) / (b - a)) * 100));
}

/** «07:30» de un minuto del día (el día siguiente sigue contando: 25:00 → «01:00»). */
export function textoHora(minuto: number): string {
  const m = ((Math.round(minuto) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** Minuto del día de «HH:MM» (o de «AAAA-MM-DDTHH:MM…»); null si no se entiende. */
export function minutoDe(hora: string): number | null {
  const m = /(?:T|^)(\d{2}):(\d{2})/.exec(hora);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

// ── Tira de próximos días ───────────────────────────────────────────────────────────────────────

export interface DiaTira {
  fecha: string;
  finDeSemana: boolean;
  /** Letra (nombre) de la guardia del día; null sin rotación. */
  guardia: string | null;
}

/** Un evento puesto en la tira: columnas (1 = primer día) y renglón dentro de su fila. */
export interface EnTira {
  evento: EventoCalendario;
  fila: FilaTira;
  /** Columna de inicio y de fin (inclusive), recortadas a la tira. */
  desde: number;
  hasta: number;
  /** Renglón dentro de la fila «eventos» (0, 1, …): dos que se enciman van en renglones distintos. */
  renglon: number;
}

export interface Tira {
  dias: DiaTira[];
  piezas: EnTira[];
  /** Renglones que ocupa la fila «eventos» (al menos 1). */
  renglonesEventos: number;
}

/**
 * Los próximos `n` días desde mañana y lo que cae en ellos. Un evento de varios días es una sola
 * pieza que cruza sus columnas (recortada si empieza antes o acaba después). En la fila «eventos»
 * las piezas que se enciman toman renglones distintos (la primera que cabe).
 */
export function armarTira(
  eventos: readonly EventoCalendario[],
  hoy: string,
  guardias: Readonly<Record<string, string | null>> = {},
  n = DIAS_TIRA,
): Tira {
  const primero = sumarDias(hoy, 1);
  const ultimo = sumarDias(hoy, n);
  const dias: DiaTira[] = Array.from({ length: n }, (_, i) => {
    const fecha = sumarDias(primero, i);
    return { fecha, finDeSemana: esFinDeSemana(fecha), guardia: guardias[fecha] ?? null };
  });
  const piezas: EnTira[] = [];
  const ocupados: number[][] = []; // por renglón, el último fin ocupado
  for (const e of eventos) {
    if (!e.fila || e.hasta < primero || e.dia > ultimo) continue;
    const desde = diasEntre(primero, e.dia < primero ? primero : e.dia) + 1;
    const hasta = diasEntre(primero, e.hasta > ultimo ? ultimo : e.hasta) + 1;
    let renglon = 0;
    if (e.fila === "eventos") {
      renglon = ocupados.findIndex((r) => r.every((fin) => fin < desde));
      if (renglon < 0) {
        renglon = ocupados.length;
        ocupados.push([]);
      }
      ocupados[renglon].push(hasta);
    }
    piezas.push({ evento: e, fila: e.fila, desde, hasta, renglon });
  }
  return { dias, piezas, renglonesEventos: Math.max(1, ocupados.length) };
}

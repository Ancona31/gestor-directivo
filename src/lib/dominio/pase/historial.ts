/**
 * Historial del internamiento en el pase de visita (p16; maqueta aprobada del pase renovado).
 * Ángel: «el historial siempre sale resumido, no se puede hacer scroll, tampoco se puede revisar los
 * pendientes que se realizaron y revisar la evidencia… para ver cómo se ha mantenido el histórico del
 * paciente durante su internamiento».
 *
 * Se arma SOLO con lo que la base ya da con la sesión de quien mira (sin funciones nuevas):
 *  - los pendientes cerrados con su resultado, sus fotos y quién/cuándo (`app.historial_pendientes`);
 *  - los estudios y documentos sueltos (`app.adjuntos_de_estancia`);
 *  - las tomas de laboratorio y las cirugías (`app.historico_laboratorios`);
 *  - los cambios de estado de la estancia (`estancia_estados`, con la RLS).
 * Una toma de laboratorio que ya cuenta como resultado de un pendiente no se repite: la dice ese
 * pendiente. Lo anulado no entra (solo el jefe lo recibe y es un error, no historia).
 * Puro: los instantes entran como ISO; el día y la hora salen con la zona de la unidad.
 */
import {
  cierreDe,
  ETIQUETA_ESTADO,
  estadoRenglon,
  leerResultado,
  resumenResultado,
  textoPendiente,
  type Adjunto,
  type EstadoVisible,
  type HistorialPendientes,
  type RenglonHistorial,
  type TipoPendiente,
} from "@/lib/dominio/censo";
import { paredEnZona } from "@/lib/dominio/fechas";
import {
  armarHistorico,
  estadoValor,
  type Historico,
  type HistoricoCrudo,
} from "@/lib/dominio/historico-labs";

/** Un cambio de estado de la estancia (fila de `estancia_estados`). */
export interface EstadoDeEstancia {
  estado: string;
  desde: string;
  motivo: string | null;
  manual: boolean;
}

/** Lo que lee el pase para el historial de un paciente; cada parte puede faltar. */
export interface DatosHistorialPase {
  historial: HistorialPendientes | null;
  adjuntos: Adjunto[] | null;
  labs: HistoricoCrudo | null;
  estados: EstadoDeEstancia[] | null;
}

export type TipoEntrada = "pend" | "lab" | "img" | "val" | "qx" | "mov";

export interface ValorDeToma {
  nombre: string;
  texto: string;
  fuera: boolean;
}

export interface EntradaHistorial {
  /** Única en el historial. */
  clave: string;
  tipo: TipoEntrada;
  /** ISO. */
  en: string;
  /** Día de pared en la zona de la unidad (AAAA-MM-DD). */
  dia: string;
  /** «07:40». */
  hora: string;
  titulo: string;
  /** El resultado en una línea («Hb 9.4 g/dL · 1 foto»); null si no hay nada que decir. */
  detalle: string | null;
  /** Algo fuera de rango (el resultado va en rojo). */
  fuera: boolean;
  /** Quién lo hizo (o lo cerró). */
  por: string | null;
  /** Se cerró sin hacerse (no aplica): apagado. */
  noAplica: boolean;
  /** Fotos vivas ligadas. */
  fotos: number;
  /** El pendiente cerrado (se abre en su detalle). */
  renglon?: RenglonHistorial;
  /** El estudio o documento suelto (se abre en el visor). */
  adjunto?: Adjunto;
  /** La toma de laboratorio (se abre con sus valores). */
  toma?: { id: string; valores: ValorDeToma[] };
}

export interface DiaHistorial {
  dia: string;
  /** Día de estancia (el del ingreso es 1). */
  numero: number;
  /** «Hoy», «Ayer», «mié 9 dic». */
  etiqueta: string;
  ingreso: boolean;
  cirugia: boolean;
  entradas: EntradaHistorial[];
}

export type FiltroHistorial = "todo" | "pend" | "lab" | "img" | "val" | "qx";

export const FILTROS_HISTORIAL: readonly { clave: FiltroHistorial; etiqueta: string }[] = [
  { clave: "todo", etiqueta: "Todo" },
  { clave: "pend", etiqueta: "Pendientes" },
  { clave: "lab", etiqueta: "Labs" },
  { clave: "img", etiqueta: "Imagen y fotos" },
  { clave: "val", etiqueta: "Valoraciones" },
  { clave: "qx", etiqueta: "Cirugía y movimientos" },
];

const VALORACIONES: ReadonlySet<TipoPendiente> = new Set<TipoPendiente>([
  "vpo",
  "vpa",
  "interconsulta",
]);
const RADIOGRAFIAS: ReadonlySet<TipoPendiente> = new Set<TipoPendiente>([
  "rx_lesion",
  "rx_torax",
  "rx_control",
]);

/** A qué grupo va un pendiente cerrado. */
export function tipoDeRenglon(tipo: TipoPendiente): TipoEntrada {
  if (VALORACIONES.has(tipo)) return "val";
  if (RADIOGRAFIAS.has(tipo)) return "img";
  if (cierreDe(tipo) === "laboratorios" || tipo === "lab_especial") return "lab";
  return "pend";
}

export function pasaFiltro(e: EntradaHistorial, f: FiltroHistorial): boolean {
  if (f === "todo") return true;
  if (f === "img") return e.tipo === "img" || e.fotos > 0;
  if (f === "qx") return e.tipo === "qx" || e.tipo === "mov";
  return e.tipo === f;
}

const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

const mediodia = (dia: string) => Date.parse(`${dia}T12:00:00Z`);

/** «Hoy», «Ayer» o «mié 9 dic» de un día de pared respecto a `hoy` (los dos AAAA-MM-DD). */
export function etiquetaDia(dia: string, hoy: string): string {
  if (dia === hoy) return "Hoy";
  if (mediodia(hoy) - mediodia(dia) === 86_400_000) return "Ayer";
  const d = new Date(mediodia(dia));
  return `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} ${MESES[d.getUTCMonth()]}`;
}

/** Día de estancia de `dia` (el del ingreso es 1). */
export function numeroDeDia(dia: string, diaIngreso: string): number {
  return Math.max(1, Math.round((mediodia(dia) - mediodia(diaIngreso)) / 86_400_000) + 1);
}

const vivas = (fotos: readonly Adjunto[] | undefined) => (fotos ?? []).filter((a) => !a.anulado_en);

function textoResumen(r: RenglonHistorial): { texto: string | null; fuera: boolean } {
  const s = resumenResultado(r);
  if (s.clase !== "resultado") return { texto: null, fuera: false };
  const partes = s.piezas.map((p) => p.texto);
  if (s.fotos) partes.push(s.fotos === 1 ? "1 foto" : `${s.fotos} fotos`);
  return { texto: partes.join(" · ") || null, fuera: s.piezas.some((p) => p.rojo) };
}

function entradaDeRenglon(
  r: RenglonHistorial,
  pared: (iso: string) => { dia: string; hora: string },
): EntradaHistorial | null {
  if (r.estado === "abierto" || !r.cerrado_en) return null;
  const e = estadoRenglon(r);
  if (e === "anulado") return null;
  const noAplica = e === "no_aplica";
  const { texto, fuera } = textoResumen(r);
  const p = pared(r.cerrado_en);
  return {
    clave: `p:${r.id}`,
    tipo: tipoDeRenglon(r.tipo),
    en: r.cerrado_en,
    ...p,
    titulo: textoPendiente(r),
    detalle: noAplica
      ? ["No aplica", r.cierre_nota].filter(Boolean).join(" · ")
      : e === "consulta_externa"
        ? "Se resuelve en consulta externa"
        : texto,
    fuera: !noAplica && fuera,
    por: r.cerrado_por?.nombre ?? null,
    noAplica,
    fotos: vivas(r.fotos).length,
    renglon: r,
  };
}

/** Las baterías que ya son el resultado de un pendiente (no se repiten como toma suelta). */
function bateriasDePendientes(renglones: readonly RenglonHistorial[]): Set<string> {
  const s = new Set<string>();
  for (const r of renglones)
    for (const b of leerResultado(r.resultado)?.labs ?? []) s.add(b.bateria_id);
  return s;
}

function valoresDeToma(h: Historico, tomaId: string): ValorDeToma[] {
  const salida: ValorDeToma[] = [];
  for (const f of h.filas) {
    const c = (f.celdas[tomaId] ?? []).find((x) => !x.anulado);
    if (!c) continue;
    salida.push({
      nombre: f.nombre,
      texto: f.unidad && !c.otro ? `${c.texto} ${f.unidad}` : c.texto,
      fuera: f.clave !== null && c.valor !== null && estadoValor(f.clave, c.valor, h.config) !== 0,
    });
  }
  return salida;
}

/**
 * El historial completo, por día (lo más reciente arriba) y, dentro del día, lo más reciente
 * primero. `hoy` es el día de pared de hoy en la zona de la unidad.
 */
export function armarHistorialPase(
  d: DatosHistorialPase,
  o: { ingresoEn: string; zona: string | null; hoy: string },
): DiaHistorial[] {
  const pared = (iso: string) => {
    const t = paredEnZona(new Date(iso), o.zona);
    return { dia: t.slice(0, 10), hora: t.slice(11, 16) };
  };
  const entradas: EntradaHistorial[] = [];
  const renglones = [...(d.historial?.protocolo ?? []), ...(d.historial?.otros ?? [])];
  const vistos = new Set<string>();
  for (const r of renglones) {
    if (vistos.has(r.id)) continue;
    vistos.add(r.id);
    const e = entradaDeRenglon(r, pared);
    if (e) entradas.push(e);
  }

  // Estudios y documentos sueltos (los ligados a un pendiente o a una batería ya van con ellos).
  for (const a of d.adjuntos ?? []) {
    if (a.anulado_en || a.pendiente_id || a.bateria_id) continue;
    const en = a.subido_en ?? a.creado_en;
    const descripcion = a.descripcion?.trim() || a.titulo?.trim() || null;
    entradas.push({
      clave: `a:${a.id}`,
      tipo: "img",
      en,
      ...pared(en),
      titulo:
        a.tipo === "estudio" ? (descripcion ?? "Estudio de imagen") : (descripcion ?? "Documento"),
      detalle: a.tipo === "estudio" ? "Estudio" : "Documento",
      fuera: false,
      por: a.creado_por?.nombre ?? null,
      noAplica: false,
      fotos: 1,
      adjunto: a,
    });
  }

  // Tomas de laboratorio y cirugías.
  if (d.labs) {
    const h = armarHistorico(d.labs);
    const ligadas = bateriasDePendientes(renglones);
    for (const t of h.tomas) {
      if (ligadas.has(t.id)) continue;
      const valores = valoresDeToma(h, t.id);
      if (!valores.length) continue;
      entradas.push({
        clave: `l:${t.id}`,
        tipo: "lab",
        en: t.tomadoEn,
        ...pared(t.tomadoEn),
        titulo: "Laboratorios",
        detalle: valores
          .slice(0, 4)
          .map((v) => `${v.nombre} ${v.texto}`)
          .join(" · "),
        fuera: valores.some((v) => v.fuera),
        por: null,
        noAplica: false,
        fotos: 0,
        toma: { id: t.id, valores },
      });
    }
    for (const c of h.cirugias) {
      entradas.push({
        clave: `q:${c.id}`,
        tipo: "qx",
        en: c.en,
        ...pared(c.en),
        titulo: c.texto ? `Cirugía: ${c.texto}` : "Cirugía",
        detalle: null,
        fuera: false,
        por: null,
        noAplica: false,
        fotos: 0,
      });
    }
  }

  // El ingreso y los cambios de estado.
  entradas.push({
    clave: "m:ingreso",
    tipo: "mov",
    en: o.ingresoEn,
    ...pared(o.ingresoEn),
    titulo: "Ingreso a piso",
    detalle: null,
    fuera: false,
    por: null,
    noAplica: false,
    fotos: 0,
  });
  for (const [i, s] of (d.estados ?? []).entries()) {
    // El estado con que nace la estancia ya lo dice «Ingreso a piso».
    if (Math.abs(Date.parse(s.desde) - Date.parse(o.ingresoEn)) < 60_000) continue;
    entradas.push({
      clave: `m:${i}:${s.desde}`,
      tipo: "mov",
      en: s.desde,
      ...pared(s.desde),
      titulo: `Pasa a ${ETIQUETA_ESTADO[s.estado as EstadoVisible] ?? s.estado}`,
      detalle: [s.motivo, s.manual ? "a mano" : null].filter(Boolean).join(" · ") || null,
      fuera: false,
      por: null,
      noAplica: false,
      fotos: 0,
    });
  }

  entradas.sort((a, b) => Date.parse(b.en) - Date.parse(a.en));
  const diaIngreso = pared(o.ingresoEn).dia;
  const diasCirugia = new Set(entradas.filter((e) => e.tipo === "qx").map((e) => e.dia));
  const porDia = new Map<string, EntradaHistorial[]>();
  for (const e of entradas) {
    const g = porDia.get(e.dia);
    if (g) g.push(e);
    else porDia.set(e.dia, [e]);
  }
  return [...porDia.entries()].map(([dia, es]) => ({
    dia,
    numero: numeroDeDia(dia, diaIngreso),
    etiqueta: etiquetaDia(dia, o.hoy),
    ingreso: dia === diaIngreso,
    cirugia: diasCirugia.has(dia),
    entradas: es,
  }));
}

/** Los días con solo lo que pasa el filtro (sin días vacíos). */
export function filtrarHistorial(
  dias: readonly DiaHistorial[],
  f: FiltroHistorial,
): DiaHistorial[] {
  if (f === "todo") return [...dias];
  return dias.flatMap((d) => {
    const entradas = d.entradas.filter((e) => pasaFiltro(e, f));
    return entradas.length ? [{ ...d, entradas }] : [];
  });
}

/** Cuántas entradas hay en cada filtro. */
export function cuentasPorFiltro(dias: readonly DiaHistorial[]): Record<FiltroHistorial, number> {
  const c: Record<FiltroHistorial, number> = { todo: 0, pend: 0, lab: 0, img: 0, val: 0, qx: 0 };
  for (const d of dias)
    for (const e of d.entradas)
      for (const f of FILTROS_HISTORIAL) if (pasaFiltro(e, f.clave)) c[f.clave]++;
  return c;
}

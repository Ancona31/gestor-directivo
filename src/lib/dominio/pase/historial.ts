/**
 * Historial del internamiento en el pase de visita (p16; maqueta aprobada del pase renovado).
 * Ángel: «el historial siempre sale resumido, no se puede hacer scroll, tampoco se puede revisar los
 * pendientes que se realizaron y revisar la evidencia… para ver cómo se ha mantenido el histórico del
 * paciente durante su internamiento».
 *
 * Desde 1001 lo da la base completo y por páginas (`app.historial_de_estancia`, lo más reciente
 * primero): los pendientes cerrados (también los que renacieron) con quién lo pidió, quién lo
 * cerró, la nota, el resultado, la guardia y sus fotos; los estudios y documentos sueltos; las tomas
 * de laboratorio que no son el resultado de un pendiente; las valoraciones sin pendiente; las
 * cirugías, su cierre y sus suspensiones; y los movimientos (ingreso, estados, otro servicio,
 * salidas de la unidad, alta iniciada, egreso). Aquí solo se traduce cada entrada a su renglón y se
 * agrupa por día. Lo anulado no llega (solo el jefe lo ve en la ficha y es un error, no historia).
 * Puro: los instantes entran como ISO; el día y la hora salen con la zona de la unidad.
 *
 * `DatosHistorialPase` (las cuatro lecturas de antes) sigue sirviendo a «Hecho desde el último
 * pase» y a «Resultados».
 */
import {
  cierreDe,
  ETIQUETA_EGRESO,
  ETIQUETA_ESTADO,
  ETIQUETA_VIA,
  estadoRenglon,
  formatoProcedimiento,
  resumenResultado,
  textoPendiente,
  type Adjunto,
  type EstadoVisible,
  type HistorialPendientes,
  type RenglonHistorial,
  type TipoEgreso,
  type TipoPendiente,
  type ViaIngreso,
} from "@/lib/dominio/censo";
import { paredEnZona } from "@/lib/dominio/fechas";
import { causaConGrupo } from "@/lib/dominio/quirofano/causas";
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
  /** Quién lo hizo (o lo cerró; en una toma suelta, quién la capturó). */
  por: string | null;
  /** Quién lo pidió (pendientes). */
  pidio?: string | null;
  /** Pasó después del último pase de visita. */
  nuevo?: boolean;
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
  const p = pared(r.cerrado_en);
  if (r.se_deshizo)
    return {
      clave: `p:${r.id}`,
      tipo: tipoDeRenglon(r.tipo),
      en: r.cerrado_en,
      ...p,
      titulo: textoPendiente(r),
      detalle: noAplica ? "Se marcó «No aplica» y se deshizo" : "Se hizo y se deshizo",
      fuera: false,
      por: r.cerrado_por?.nombre ?? null,
      noAplica: true,
      fotos: 0,
      renglon: r,
    };
  const { texto, fuera } = textoResumen(r);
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

// ── Lectura de la base (app.historial_de_estancia, 1001) ─────────────────────────────
/** Una entrada tal como llega: `clase`, `clave`, `en` y lo suyo. */
export type EntradaCruda = { clase: string; clave: string; en: string } & Record<string, unknown>;

export interface PaginaHistorial {
  entradas: EntradaCruda[];
  /** El `antes` de la página que sigue; null si ya no hay más. */
  siguiente: string | null;
  ingresoEn: string | null;
  egresoEn: string | null;
  zona: string | null;
  /** Rangos de laboratorio del servicio (para lo fuera de rango). */
  config: unknown;
  /** Desde cuándo cuenta «nuevo desde el último pase» (app.ultimo_pase_de). */
  ultimoPase: string | null;
}

const texto = (x: unknown): string | null => (typeof x === "string" && x ? x : null);
const objeto = (x: unknown): Record<string, unknown> | null =>
  x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : null;

/** El jsonb de `app.historial_de_estancia` con sus vacíos rellenos. */
export function leerPaginaHistorial(crudo: unknown): PaginaHistorial {
  const c = objeto(crudo) ?? {};
  const entradas = Array.isArray(c.entradas)
    ? c.entradas.flatMap((x): EntradaCruda[] => {
        const o = objeto(x);
        const clase = texto(o?.clase);
        const clave = texto(o?.clave);
        const en = texto(o?.en);
        return o && clase && clave && en ? [{ ...o, clase, clave, en }] : [];
      })
    : [];
  return {
    entradas,
    siguiente: texto(c.siguiente),
    ingresoEn: texto(c.ingreso_en),
    egresoEn: texto(c.egreso_en),
    zona: texto(c.zona),
    config: c.config ?? null,
    ultimoPase: texto(objeto(c.ultimo_pase)?.desde),
  };
}

/**
 * Junta una página nueva con lo ya cargado. `nueva` es la primera (relectura en vivo): sustituye
 * lo cargado desde su última entrada y deja lo más viejo que ya estaba; si no, se agrega al final.
 * Sin repetir claves, lo más reciente primero.
 */
export function unirPaginas(
  cargadas: readonly EntradaCruda[],
  nueva: readonly EntradaCruda[],
  o: { primera: boolean },
): EntradaCruda[] {
  let base: readonly EntradaCruda[] = cargadas;
  if (o.primera) {
    const ultima = nueva.at(-1);
    base = ultima ? cargadas.filter((e) => Date.parse(e.en) < Date.parse(ultima.en)) : [];
  }
  const vistas = new Set<string>();
  const salida: EntradaCruda[] = [];
  for (const e of o.primera ? [...nueva, ...base] : [...base, ...nueva]) {
    if (vistas.has(e.clave)) continue;
    vistas.add(e.clave);
    salida.push(e);
  }
  return salida.sort((a, b) => Date.parse(b.en) - Date.parse(a.en));
}

const VALORACION: Record<string, string> = { vpo: "VPO", vpa: "VPA" };
const RESULTADO_VALORACION: Record<string, string> = {
  apto: "Apto",
  no_apto: "No apto",
  apto_con_recomendaciones: "Apto con recomendaciones",
};
const SALIDA: Record<string, string> = {
  estudio: "a un estudio",
  interconsulta: "a interconsulta",
  procedimiento: "a un procedimiento",
  otro: "de la unidad",
};

/** Título y detalle de un movimiento. */
function movimiento(c: EntradaCruda): { titulo: string; detalle: string | null } {
  const unir = (...xs: unknown[]) => xs.map(texto).filter(Boolean).join(" · ") || null;
  switch (c.que) {
    case "ingreso":
      return {
        titulo: "Ingreso a piso",
        detalle: unir(
          c.cama ? `Cama ${String(c.cama)}` : null,
          ETIQUETA_VIA[c.via as ViaIngreso] ?? null,
        ),
      };
    case "estado":
      return {
        titulo: `Pasa a ${ETIQUETA_ESTADO[c.estado as EstadoVisible] ?? String(c.estado)}`,
        detalle: unir(c.motivo, c.manual === true ? "a mano" : null),
      };
    case "otro_servicio":
      return {
        titulo: `Pasa a ${texto(c.servicio) ?? "otro servicio"}`,
        detalle: unir(c.motivo, c.cama_nueva ? `cama ${String(c.cama_nueva)}` : null),
      };
    case "regresa":
      return {
        titulo: "Regresa al servicio",
        detalle: unir(c.cama_nueva ? `cama ${String(c.cama_nueva)}` : null),
      };
    case "salida":
      return {
        titulo: `Sale ${SALIDA[String(c.motivo)] ?? "de la unidad"}`,
        detalle: unir(c.destino, c.detalle),
      };
    case "regreso":
      return { titulo: "Regresa a la unidad", detalle: unir(c.destino) };
    case "alta_iniciada":
      return {
        titulo: "Alta iniciada",
        detalle: unir(c.fecha ? `para el ${String(c.fecha)}` : null),
      };
    case "alta_cancelada":
      return { titulo: "Se canceló el alta", detalle: null };
    case "egreso":
      return {
        titulo: `Egreso: ${ETIQUETA_EGRESO[c.tipo as TipoEgreso] ?? "egreso"}`,
        detalle: unir(c.destino),
      };
    default:
      return { titulo: "Movimiento", detalle: null };
  }
}

/** Una entrada cruda a su renglón (null si no se sabe decir). */
function entradaDe(
  c: EntradaCruda,
  pared: (iso: string) => { dia: string; hora: string },
  o: { zona: string | null; config: unknown; ingresoEn: string },
): EntradaHistorial | null {
  const comun = {
    clave: c.clave,
    en: c.en,
    ...pared(c.en),
    fuera: false,
    noAplica: false,
    fotos: 0,
  };
  const por = texto(c.por);
  switch (c.clase) {
    case "pendiente": {
      const r = objeto(c.renglon) as RenglonHistorial | null;
      if (!r) return null;
      const e = entradaDeRenglon(r, pared);
      return e ? { ...e, clave: c.clave, pidio: r.creado_por?.nombre ?? null } : null;
    }
    case "adjunto": {
      const a = objeto(c.adjunto) as Adjunto | null;
      if (!a || a.anulado_en) return null;
      const descripcion = a.descripcion?.trim() || a.titulo?.trim() || null;
      return {
        ...comun,
        tipo: "img",
        titulo:
          a.tipo === "estudio"
            ? (descripcion ?? "Estudio de imagen")
            : (descripcion ?? "Documento"),
        detalle: a.tipo === "estudio" ? "Estudio" : "Documento",
        por: a.creado_por?.nombre ?? null,
        fotos: 1,
        adjunto: a,
      };
    }
    case "toma": {
      const crudo: HistoricoCrudo = {
        estancia_id: "",
        ingreso_en: o.ingresoEn,
        egreso_en: null,
        zona: o.zona,
        config: o.config,
        fijos: Array.isArray(c.fijos) ? (c.fijos as HistoricoCrudo["fijos"]) : [],
        otros: Array.isArray(c.otros) ? (c.otros as HistoricoCrudo["otros"]) : [],
        cirugias: [],
      };
      const h = armarHistorico(crudo);
      const t = h.tomas[0];
      if (!t) return null;
      const valores = valoresDeToma(h, t.id);
      if (!valores.length) return null;
      return {
        ...comun,
        tipo: "lab",
        titulo: "Laboratorios",
        detalle: valores
          .slice(0, 4)
          .map((v) => `${v.nombre} ${v.texto}`)
          .join(" · "),
        fuera: valores.some((v) => v.fuera),
        por,
        toma: { id: t.id, valores },
      };
    }
    case "valoracion": {
      const resultado = RESULTADO_VALORACION[String(c.resultado)] ?? null;
      return {
        ...comun,
        tipo: "val",
        titulo: VALORACION[String(c.tipo)] ?? "Valoración",
        detalle:
          [resultado, texto(c.riesgo), texto(c.valoro), texto(c.nota)]
            .filter(Boolean)
            .join(" · ") || null,
        fuera: c.resultado === "no_apto",
        por,
      };
    }
    case "cirugia":
      return {
        ...comun,
        tipo: "qx",
        // Con su código (1137), como el diagnóstico.
        titulo: texto(c.texto)
          ? `Cirugía: ${formatoProcedimiento({ cie9: texto(c.procedimiento_cie9), texto: String(c.texto) })}`
          : "Cirugía",
        detalle:
          [
            texto(c.cirujano) ? `Operó ${String(c.cirujano)}` : null,
            c.fue_la_planeada === false ? "No fue la planeada" : null,
            texto(c.notas),
          ]
            .filter(Boolean)
            .join(" · ") || null,
        por,
      };
    case "suspension":
      return {
        ...comun,
        tipo: "qx",
        titulo: texto(c.texto)
          ? `${c.tipo === "cancelada" ? "Se canceló" : "Se suspendió"}: ${formatoProcedimiento({ cie9: texto(c.procedimiento_cie9), texto: String(c.texto) })}`
          : c.tipo === "cancelada"
            ? "Cirugía cancelada"
            : "Cirugía suspendida",
        // El motivo en palabras, no su clave (`falta_insumos`, `egreso_traslado`).
        detalle:
          [texto(c.causa) && (causaConGrupo(String(c.causa)) ?? texto(c.causa)), texto(c.detalle)]
            .filter(Boolean)
            .join(" · ") || null,
        fuera: true,
        por,
      };
    case "movimiento":
      return { ...comun, tipo: "mov", ...movimiento(c), por };
    default:
      return null;
  }
}

/**
 * El historial cargado, por día (lo más reciente arriba) y, dentro del día, lo más reciente
 * primero. `hoy` es el día de pared de hoy en la zona de la unidad; `ultimoPase`, desde cuándo una
 * entrada es «nueva».
 */
export function armarHistorialPase(
  entradasCrudas: readonly EntradaCruda[],
  o: {
    ingresoEn: string;
    zona: string | null;
    hoy: string;
    config?: unknown;
    ultimoPase?: string | null;
  },
): DiaHistorial[] {
  const pared = (iso: string) => {
    const t = paredEnZona(new Date(iso), o.zona);
    return { dia: t.slice(0, 10), hora: t.slice(11, 16) };
  };
  const desde = o.ultimoPase ? Date.parse(o.ultimoPase) : null;
  const vistas = new Set<string>();
  const entradas: EntradaHistorial[] = [];
  for (const c of entradasCrudas) {
    if (vistas.has(c.clave)) continue;
    vistas.add(c.clave);
    const e = entradaDe(c, pared, {
      zona: o.zona,
      config: o.config ?? null,
      ingresoEn: o.ingresoEn,
    });
    if (!e) continue;
    if (desde !== null && Date.parse(e.en) > desde && !e.renglon?.se_deshizo) e.nuevo = true;
    entradas.push(e);
  }
  entradas.sort((a, b) => Date.parse(b.en) - Date.parse(a.en));
  const diaIngreso = pared(o.ingresoEn).dia;
  const diasCirugia = new Set(
    entradas.filter((e) => e.tipo === "qx" && e.clave.startsWith("q:")).map((e) => e.dia),
  );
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

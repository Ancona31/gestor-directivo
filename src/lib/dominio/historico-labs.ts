/**
 * Histórico de laboratorios (Ángel, 9 dic; maqueta aprobada
 * docs/especificacion/origen/maquetas/historico-de-laboratorios.html; base 0710).
 *
 * Aquí, sin pantalla: los parámetros con clave, la configuración del servicio (rangos normales,
 * cortes, unidad de la PCR y los 5 del pase; espejo de app.config_labs), cómo se marca un valor
 * (dentro, ↑ arriba, ↓ abajo), los «otros» reconocidos por su nombre (espejo de
 * app.lab_clave_de_nombre y app.lab_unidad_de), la conversión de la PCR, y el armado de la
 * gráfica y la tabla a partir de app.historico_laboratorios. Cambiar un rango no altera lo
 * capturado: solo cómo se marca.
 */
import type { LabEnTexto } from "./censo/textos-de-laboratorio";
import { paredEnZona } from "./fechas";
import { GLUCOSA_FABRICA, TEXTO_BANDA_GLUCOSA, bandaGlucosa, type LimitesGlucosa } from "./glucosa";

// ── Parámetros ──────────────────────────────────────────────────────────────────
export type ClaveParametro =
  | "hb"
  | "tp"
  | "inr"
  | "ttpa"
  | "plaquetas"
  | "glucosa"
  | "creatinina"
  | "pcr"
  | "procalcitonina"
  | "tsh";

/** Orden de la tabla, la lista de rangos y la elección del pase. */
export const CLAVES_PARAMETRO: readonly ClaveParametro[] = [
  "hb",
  "tp",
  "inr",
  "ttpa",
  "plaquetas",
  "glucosa",
  "creatinina",
  "pcr",
  "procalcitonina",
  "tsh",
];

export type UnidadPcr = "mg/L" | "mg/dL";

export interface Parametro {
  clave: ClaveParametro;
  nombre: string;
  /** En la tarjeta del pase y en las minigráficas. */
  corto: string;
  /** La de la PCR depende del servicio: `unidadDe`. */
  unidad: string;
  decimales: number;
  /** Las plaquetas se guardan por µL y se muestran en miles. */
  factor: number;
}

export const PARAMETROS: Readonly<Record<ClaveParametro, Parametro>> = {
  hb: { clave: "hb", nombre: "Hemoglobina", corto: "Hb", unidad: "g/dL", decimales: 1, factor: 1 },
  tp: {
    clave: "tp",
    nombre: "Tiempo de protrombina",
    corto: "TP",
    unidad: "s",
    decimales: 1,
    factor: 1,
  },
  inr: { clave: "inr", nombre: "INR", corto: "INR", unidad: "", decimales: 2, factor: 1 },
  ttpa: { clave: "ttpa", nombre: "TTPa", corto: "TTPa", unidad: "s", decimales: 1, factor: 1 },
  plaquetas: {
    clave: "plaquetas",
    nombre: "Plaquetas",
    corto: "Plaq",
    unidad: "mil/µL",
    decimales: 0,
    factor: 1000,
  },
  glucosa: {
    clave: "glucosa",
    nombre: "Glucosa",
    corto: "Glu",
    unidad: "mg/dL",
    decimales: 0,
    factor: 1,
  },
  creatinina: {
    clave: "creatinina",
    nombre: "Creatinina",
    corto: "Cr",
    unidad: "mg/dL",
    decimales: 2,
    factor: 1,
  },
  pcr: {
    clave: "pcr",
    nombre: "Proteína C reactiva",
    corto: "PCR",
    unidad: "mg/L",
    decimales: 1,
    factor: 1,
  },
  procalcitonina: {
    clave: "procalcitonina",
    nombre: "Procalcitonina",
    corto: "PCT",
    unidad: "ng/mL",
    decimales: 2,
    factor: 1,
  },
  tsh: { clave: "tsh", nombre: "TSH", corto: "TSH", unidad: "mUI/L", decimales: 2, factor: 1 },
};

export const esClaveParametro = (x: unknown): x is ClaveParametro =>
  typeof x === "string" && (CLAVES_PARAMETRO as readonly string[]).includes(x);

/** Unidad con que se muestra (la de la PCR, la del servicio). */
export function unidadDe(clave: ClaveParametro, cfg: Pick<ConfigLabs, "pcrUnidad">): string {
  return clave === "pcr" ? cfg.pcrUnidad : PARAMETROS[clave].unidad;
}

/** Decimales con que se muestra (la PCR en mg/dL lleva dos). */
export function decimalesDe(clave: ClaveParametro, cfg: Pick<ConfigLabs, "pcrUnidad">): number {
  return clave === "pcr" && cfg.pcrUnidad === "mg/dL" ? 2 : PARAMETROS[clave].decimales;
}

/** «10.6», «236», «0.48»: en la unidad que se muestra (plaquetas en miles), sin ceros de más. */
export function formatoValor(
  clave: ClaveParametro,
  valor: number,
  cfg: Pick<ConfigLabs, "pcrUnidad">,
): string {
  const p = PARAMETROS[clave];
  return (valor / p.factor).toLocaleString("es-MX", {
    maximumFractionDigits: decimalesDe(clave, cfg),
    minimumFractionDigits: 0,
  });
}

// ── PCR: mg/dL ↔ mg/L ───────────────────────────────────────────────────────────
/** 1 mg/dL = 10 mg/L. */
export function convertirPcr(valor: number, de: UnidadPcr, a: UnidadPcr): number {
  if (de === a) return valor;
  return de === "mg/dL"
    ? Math.round(valor * 10 * 1000) / 1000
    : Math.round((valor / 10) * 1e5) / 1e5;
}

// ── «Otros» reconocidos por su nombre (espejo de 0710) ─────────────────────────
/** Minúsculas, sin acentos, solo letras y números separados por un espacio. */
export function nombreNormal(nombre: string | null | undefined): string {
  return (nombre ?? "")
    .toLowerCase()
    .replace(
      /[áéíóúüñ]/g,
      (c) => ({ á: "a", é: "e", í: "i", ó: "o", ú: "u", ü: "u", ñ: "n" })[c] ?? c,
    )
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const NOMBRES: Readonly<Record<string, ClaveParametro>> = {
  pcr: "pcr",
  "proteina c reactiva": "pcr",
  "proteina c": "pcr",
  "pcr cuantitativa": "pcr",
  "proteina c reactiva cuantitativa": "pcr",
  procalcitonina: "procalcitonina",
  pct: "procalcitonina",
  creatinina: "creatinina",
  "creatinina serica": "creatinina",
  cr: "creatinina",
  creat: "creatinina",
  inr: "inr",
  ttp: "ttpa",
  ttpa: "ttpa",
  "ttp a": "ttpa",
  tpt: "ttpa",
  aptt: "ttpa",
  "tiempo de tromboplastina parcial": "ttpa",
  "tiempo de tromboplastina parcial activada": "ttpa",
};

/** La clave del parámetro con ese nombre (null si no es ninguno de los nuevos). */
export function claveDeNombre(nombre: string | null | undefined): ClaveParametro | null {
  return NOMBRES[nombreNormal(nombre)] ?? null;
}

/**
 * La unidad de un «otro» reconocido, normalizada; null si no es la del parámetro ni convertible
 * (entonces solo va en la tabla). Sin unidad vale la del parámetro, salvo la PCR.
 */
export function unidadReconocida(clave: ClaveParametro, unidad: string | null): string | null {
  const u = (unidad ?? "").toLowerCase().replace(/\s/g, "");
  switch (clave) {
    case "pcr":
      return u === "mg/l" ? "mg/L" : u === "mg/dl" ? "mg/dL" : null;
    case "creatinina":
      return u === "" || u === "mg/dl" ? "mg/dL" : null;
    case "inr":
      return u === "" ? "" : null;
    case "ttpa":
      return ["", "s", "seg", "segs", "segundos", "sec"].includes(u) ? "s" : null;
    case "procalcitonina":
      return ["", "ng/ml", "ug/l", "µg/l", "mcg/l"].includes(u) ? "ng/mL" : null;
    default:
      return null;
  }
}

// ── Configuración del servicio (espejo de app.config_labs) ──────────────────────
export interface Rango {
  min: number | null;
  max: number | null;
}

export type ClaveCorte =
  | "hb_baja"
  | "hb_transfusion"
  | "tp_prolongado_seg"
  | "plaquetas_bajas"
  | "glucosa_no_operable"
  | "tsh_baja"
  | "tsh_alta"
  | "tsh_critica"
  | "procalcitonina_posible"
  | "procalcitonina_probable"
  | "procalcitonina_sepsis";

export interface ConfigLabs {
  rangos: Record<ClaveParametro, Rango>;
  cortes: Record<ClaveCorte, number>;
  pcrUnidad: UnidadPcr;
  /** Los cinco de la tarjeta del pase, en orden. */
  pase: ClaveParametro[];
  fabrica: {
    rangos: Record<ClaveParametro, Rango>;
    cortes: Record<ClaveCorte, number>;
    pcrUnidad: UnidadPcr;
    pase: ClaveParametro[];
  };
}

/** Rangos de fábrica de la PCR según su unidad. */
export const RANGO_PCR_FABRICA: Readonly<Record<UnidadPcr, Rango>> = {
  "mg/L": { min: null, max: 5 },
  "mg/dL": { min: null, max: 0.5 },
};

const RANGOS_FABRICA: Readonly<Record<ClaveParametro, Rango>> = {
  hb: { min: 10, max: null },
  tp: { min: 11, max: 13.5 },
  inr: { min: 0.8, max: 1.1 },
  ttpa: { min: 25, max: 35 },
  plaquetas: { min: 150_000, max: 400_000 },
  // 0711 (Ángel, 9 dic): en ayuno. Arriba y hasta el corte de no operable, amarillo.
  glucosa: { min: GLUCOSA_FABRICA.min, max: GLUCOSA_FABRICA.max },
  creatinina: { min: 0.7, max: 1.3 },
  pcr: RANGO_PCR_FABRICA["mg/L"],
  procalcitonina: { min: null, max: 0.1 },
  tsh: { min: 0.4, max: 4.5 },
};

const CORTES_FABRICA: Readonly<Record<ClaveCorte, number>> = {
  hb_baja: 10,
  hb_transfusion: 8,
  tp_prolongado_seg: 15,
  plaquetas_bajas: 150_000,
  glucosa_no_operable: GLUCOSA_FABRICA.noOperable,
  tsh_baja: 0.4,
  tsh_alta: 4.5,
  tsh_critica: 10,
  procalcitonina_posible: 0.25,
  procalcitonina_probable: 0.5,
  procalcitonina_sepsis: 2,
};

export const PASE_FABRICA: readonly ClaveParametro[] = [
  "hb",
  "tp",
  "plaquetas",
  "glucosa",
  "creatinina",
];

export const CONFIG_LABS_FABRICA: Readonly<ConfigLabs> = Object.freeze({
  rangos: { ...RANGOS_FABRICA },
  cortes: { ...CORTES_FABRICA },
  pcrUnidad: "mg/L" as UnidadPcr,
  pase: [...PASE_FABRICA],
  fabrica: {
    rangos: { ...RANGOS_FABRICA },
    cortes: { ...CORTES_FABRICA },
    pcrUnidad: "mg/L" as UnidadPcr,
    pase: [...PASE_FABRICA],
  },
});

const num = (x: unknown): number | null =>
  typeof x === "number" && Number.isFinite(x)
    ? x
    : typeof x === "string" && x.trim() !== "" && Number.isFinite(Number(x))
      ? Number(x)
      : null;

function rangosDe(
  x: unknown,
  fabrica: Record<ClaveParametro, Rango>,
): Record<ClaveParametro, Rango> {
  const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const r = { ...fabrica };
  for (const k of CLAVES_PARAMETRO) {
    const v = o[k] as { min?: unknown; max?: unknown } | undefined;
    if (!v || typeof v !== "object") continue;
    const min = num(v.min);
    const max = num(v.max);
    if (min === null && max === null) continue;
    if (min !== null && max !== null && min >= max) continue;
    r[k] = { min, max };
  }
  return r;
}

function cortesDe(x: unknown, fabrica: Record<ClaveCorte, number>): Record<ClaveCorte, number> {
  const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const r = { ...fabrica };
  for (const k of Object.keys(fabrica) as ClaveCorte[]) {
    const v = num(o[k]);
    if (v !== null) r[k] = v;
  }
  return r;
}

function paseDe(x: unknown, fabrica: readonly ClaveParametro[]): ClaveParametro[] {
  if (
    Array.isArray(x) &&
    x.length === 5 &&
    x.every(esClaveParametro) &&
    new Set(x as string[]).size === 5
  )
    return [...(x as ClaveParametro[])];
  return [...fabrica];
}

const unidadPcr = (x: unknown, defecto: UnidadPcr): UnidadPcr =>
  x === "mg/L" || x === "mg/dL" ? x : defecto;

/**
 * La glucosa con mínimo y máximo, y el máximo debajo del corte de no operable (espejo de
 * app.glucosa_normal, 0711); si no, la de fábrica con el máximo recortado al corte.
 */
function glucosaAlineada(
  rangos: Record<ClaveParametro, Rango>,
  fabrica: Record<ClaveParametro, Rango>,
  cortes: Record<ClaveCorte, number>,
): Record<ClaveParametro, Rango> {
  const g = rangos.glucosa;
  const corte = cortes.glucosa_no_operable;
  if (g.min !== null && g.max !== null && g.max < corte) return rangos;
  const f = fabrica.glucosa;
  return {
    ...rangos,
    glucosa: {
      min: f.min ?? GLUCOSA_FABRICA.min,
      max: Math.min(f.max ?? GLUCOSA_FABRICA.max, corte),
    },
  };
}

/** Lo que devuelve la base (app.config_labs) o cualquier objeto parcial; lo malformado, de fábrica. */
export function normalizarConfigLabs(entrada: unknown): ConfigLabs {
  const o = (entrada && typeof entrada === "object" ? entrada : {}) as Record<string, unknown>;
  const f = (o.fabrica && typeof o.fabrica === "object" ? o.fabrica : {}) as Record<
    string,
    unknown
  >;
  const pcrFabrica = unidadPcr(f.pcr_unidad, "mg/L");
  const pcrUnidadActual = unidadPcr(o.pcr_unidad, pcrFabrica);
  const rangosFabrica = rangosDe(f.rangos, {
    ...RANGOS_FABRICA,
    pcr: RANGO_PCR_FABRICA[pcrUnidadActual],
  });
  const cortesFabrica = cortesDe(f.cortes, CORTES_FABRICA);
  const paseFabrica = paseDe(f.pase, PASE_FABRICA);
  const cortes = cortesDe(o.cortes, cortesFabrica);
  return {
    rangos: glucosaAlineada(rangosDe(o.rangos, rangosFabrica), rangosFabrica, cortes),
    cortes,
    pcrUnidad: pcrUnidadActual,
    pase: paseDe(o.pase, paseFabrica),
    fabrica: {
      rangos: rangosFabrica,
      cortes: cortesFabrica,
      pcrUnidad: pcrFabrica,
      pase: paseFabrica,
    },
  };
}

// ── Cómo se marca un valor ──────────────────────────────────────────────────────
/** -1 debajo del normal, 0 dentro (o sin rango), 1 arriba. Los extremos cuentan como normales. */
export type Estado = -1 | 0 | 1;

export function estadoValor(clave: ClaveParametro, valor: number, cfg: ConfigLabs): Estado {
  const r = cfg.rangos[clave];
  if (r.min !== null && valor < r.min) return -1;
  if (r.max !== null && valor > r.max) return 1;
  return 0;
}

/** Los límites de la glucosa en tres bandas (0711) con la configuración del servicio. */
export function limitesGlucosaDe(cfg: Pick<ConfigLabs, "rangos" | "cortes">): LimitesGlucosa {
  const r = cfg.rangos.glucosa;
  const noOperable = cfg.cortes.glucosa_no_operable;
  return {
    min: r.min ?? GLUCOSA_FABRICA.min,
    max: Math.min(r.max ?? GLUCOSA_FABRICA.max, noOperable),
    noOperable,
  };
}

/**
 * Cómo se pinta un valor: «normal», «alerta» (amarillo) o «rojo». Solo la glucosa tiene banda de
 * alerta (Ángel, 9 dic: 126–190); en los demás, todo lo que sale del normal es rojo.
 */
export type Nivel = "normal" | "alerta" | "rojo";

export function nivelValor(clave: ClaveParametro, valor: number, cfg: ConfigLabs): Nivel {
  if (clave === "glucosa") {
    const b = bandaGlucosa(valor, limitesGlucosaDe(cfg));
    return b === "normal" ? "normal" : b === "alerta" ? "alerta" : "rojo";
  }
  return estadoValor(clave, valor, cfg) === 0 ? "normal" : "rojo";
}

/** «10 o más», «60–125», «hasta 5»: el rango normal en la unidad que se muestra. */
export function textoRango(clave: ClaveParametro, cfg: ConfigLabs, r = cfg.rangos[clave]): string {
  const f = (v: number) => formatoValor(clave, v, cfg);
  if (r.min !== null && r.max !== null) return `${f(r.min)}–${f(r.max)}`;
  if (r.min !== null) return `${f(r.min)} o más`;
  if (r.max !== null) return `hasta ${f(r.max)}`;
  return "sin rango";
}

/**
 * El rango de la primera columna de la tabla (y la hoja impresa): el normal, y en la glucosa además
 * hasta dónde llega el amarillo («60–125 · alerta hasta 190»).
 */
export function textoRangoTabla(clave: ClaveParametro, cfg: ConfigLabs): string {
  const r = textoRango(clave, cfg);
  if (clave !== "glucosa") return r;
  return `${r} · alerta hasta ${formatoValor(clave, limitesGlucosaDe(cfg).noOperable, cfg)}`;
}

export interface CorteLinea {
  clave: ClaveCorte;
  valor: number;
  /** «Anemia severa 8». */
  etiqueta: string;
  /** Hacia dónde se pasa: «debajo» (Hb, plaquetas) o «arriba». */
  sentido: "debajo" | "arriba";
}

/** Las líneas punteadas del servicio para un parámetro (en su unidad guardada). */
export function cortesDeParametro(clave: ClaveParametro, cfg: ConfigLabs): CorteLinea[] {
  const c = cfg.cortes;
  const f = (v: number) => formatoValor(clave, v, cfg);
  switch (clave) {
    case "hb":
      return [
        {
          clave: "hb_baja",
          valor: c.hb_baja,
          etiqueta: `Anemia ${f(c.hb_baja)}`,
          sentido: "debajo",
        },
        {
          clave: "hb_transfusion",
          valor: c.hb_transfusion,
          etiqueta: `Anemia severa ${f(c.hb_transfusion)}`,
          sentido: "debajo",
        },
      ];
    case "tp":
      return [
        {
          clave: "tp_prolongado_seg",
          valor: c.tp_prolongado_seg,
          etiqueta: `TP prolongado ${f(c.tp_prolongado_seg)}`,
          sentido: "arriba",
        },
      ];
    case "plaquetas":
      return [
        {
          clave: "plaquetas_bajas",
          valor: c.plaquetas_bajas,
          etiqueta: `Plaquetas bajas ${f(c.plaquetas_bajas)}`,
          sentido: "debajo",
        },
      ];
    case "glucosa":
      return [
        {
          clave: "glucosa_no_operable",
          valor: c.glucosa_no_operable,
          etiqueta: `Descontrol, no operable ${f(c.glucosa_no_operable)}`,
          sentido: "arriba",
        },
      ];
    case "procalcitonina":
      return [
        {
          clave: "procalcitonina_probable",
          valor: c.procalcitonina_probable,
          etiqueta: `Bacteriana probable ${f(c.procalcitonina_probable)}`,
          sentido: "arriba",
        },
        {
          clave: "procalcitonina_sepsis",
          valor: c.procalcitonina_sepsis,
          etiqueta: `Sepsis probable ${f(c.procalcitonina_sepsis)}`,
          sentido: "arriba",
        },
      ];
    case "tsh":
      return [
        {
          clave: "tsh_critica",
          valor: c.tsh_critica,
          etiqueta: `TSH crítica ${f(c.tsh_critica)}`,
          sentido: "arriba",
        },
      ];
    default:
      return [];
  }
}

/** Los cortes que el valor rebasa (Hb 7.6 → «Anemia», «Anemia severa»). */
export function cortesRebasados(
  clave: ClaveParametro,
  valor: number,
  cfg: ConfigLabs,
): CorteLinea[] {
  return cortesDeParametro(clave, cfg).filter((c) =>
    c.sentido === "debajo" ? valor < c.valor : valor > c.valor,
  );
}

/**
 * Lo que se dice del valor: «Anemia severa», «Arriba del normal», «Dentro del normal». La Hb lo
 * dice con las palabras de Ángel («de 10 para abajo, anemia, y de 8 para abajo, anemia severa»).
 */
export function textoEstado(clave: ClaveParametro, valor: number, cfg: ConfigLabs): string {
  const e = estadoValor(clave, valor, cfg);
  if (clave === "hb" && e < 0)
    return valor < cfg.cortes.hb_transfusion ? "Anemia severa" : "Anemia";
  if (clave === "glucosa") return TEXTO_BANDA_GLUCOSA[bandaGlucosa(valor, limitesGlucosaDe(cfg))];
  return e > 0 ? "Arriba del normal" : e < 0 ? "Debajo del normal" : "Dentro del normal";
}

export type Tendencia = "sube" | "baja" | "igual";
export const tendencia = (actual: number, anterior: number | null | undefined): Tendencia | null =>
  anterior === null || anterior === undefined
    ? null
    : actual > anterior
      ? "sube"
      : actual < anterior
        ? "baja"
        : "igual";
export const FLECHA_TENDENCIA: Readonly<Record<Tendencia, string>> = {
  sube: "▴",
  baja: "▾",
  igual: "=",
};

// ── Lo que llega de la base (app.historico_laboratorios) ────────────────────────
export interface RenglonFijosCrudo {
  id: string;
  bateria_id: string | null;
  tomado_en: string;
  con_hora: boolean;
  contexto: string | null;
  secuencia: number;
  valores: Partial<Record<ClaveParametro, number>>;
  pcr_unidad: UnidadPcr | null;
  anulado_en: string | null;
  anulado_motivo: string | null;
}

export interface OtroCrudo {
  id: string;
  nombre: string;
  valor: string;
  valor_numero: number | null;
  unidad: string | null;
  tomado_en: string;
  bateria_id: string | null;
  secuencia: number;
  con_hora: boolean;
  corregido_en: string | null;
  anulado_en: string | null;
  anulado_motivo: string | null;
}

export interface HistoricoCrudo {
  estancia_id: string;
  ingreso_en: string;
  egreso_en: string | null;
  /** Para el encabezado y la hoja impresa. */
  paciente?: string | null;
  cama?: string | null;
  zona: string | null;
  config: unknown;
  fijos: RenglonFijosCrudo[];
  otros: OtroCrudo[];
  /** El procedimiento y su código CIE-9-MC (1137). */
  cirugias: { id: string; en: string; texto: string | null; procedimiento_cie9?: string | null }[];
  /** Lo cerrado como texto que nadie ha pasado a laboratorios (pedido 98). */
  en_texto?: LabEnTexto[];
}

// ── Lo que dibuja la pantalla ──────────────────────────────────────────────────
/** Una toma (columna de la tabla): la batería, o lo de antes de las baterías por su fecha. */
export interface Toma {
  id: string;
  tomadoEn: string;
  conHora: boolean;
}

export interface Medicion {
  /** La toma a la que pertenece. */
  toma: string;
  tomadoEn: string;
  conHora: boolean;
  /** En la unidad con que se grafica (la PCR, la del servicio; las plaquetas, por µL). */
  valor: number;
  /** Tal como se capturó («9.8 mg/dL»), si se convirtió o es un «otro». */
  capturado: string | null;
  /** Se capturó en otra unidad y se convirtió (solo la PCR). */
  convertido: boolean;
  /** Vino de un «otro» de texto libre reconocido por su nombre. */
  otro: boolean;
}

/** Una celda de la tabla: el valor como se ve, con lo anulado y lo corregido. */
export interface Celda {
  texto: string;
  /** Para ↑ ↓ y ▴ ▾ (null si no es número graficable). */
  valor: number | null;
  anulado: boolean;
  motivo: string | null;
  corregido: boolean;
  otro: boolean;
  convertido: boolean;
}

/** Un renglón de la tabla: un parámetro con clave o un «otro» por su nombre. */
export interface FilaTabla {
  id: string;
  /** null en los «otros» sin clave. */
  clave: ClaveParametro | null;
  nombre: string;
  unidad: string;
  /** «10 o más» (null sin rango). */
  rango: string | null;
  celdas: Record<string, Celda[]>;
}

export interface SerieOtro {
  id: string;
  nombre: string;
  unidad: string;
  puntos: Medicion[];
}

export interface Historico {
  config: ConfigLabs;
  zona: string | null;
  ingresoEn: string;
  egresoEn: string | null;
  paciente: string | null;
  cama: string | null;
  /** Lo más viejo primero. */
  tomas: Toma[];
  /** Puntos graficables (sin anulados), lo más viejo primero. */
  series: Record<ClaveParametro, Medicion[]>;
  /** Los «otros» sin clave con al menos un número: gráfica simple, sin banda. */
  otros: SerieOtro[];
  filas: FilaTabla[];
  /** El procedimiento y su código CIE-9-MC (1137). */
  cirugias: { id: string; en: string; texto: string | null; procedimiento_cie9?: string | null }[];
  /** Lo que solo está anotado como texto: se enseña aparte y no cuenta (pedido 98). */
  enTexto: LabEnTexto[];
}

const idToma = (bateria: string | null, tomadoEn: string) => bateria ?? `legado:${tomadoEn}`;

function ordenar<T extends { tomadoEn: string }>(xs: T[]): T[] {
  return xs.sort((a, b) => Date.parse(a.tomadoEn) - Date.parse(b.tomadoEn));
}

/** «9.8 mg/dL» */
const conUnidad = (v: string, u: string | null) => (u ? `${v} ${u}` : v);

/** El histórico listo para dibujar. */
export function armarHistorico(h: HistoricoCrudo): Historico {
  const config = normalizarConfigLabs(h.config);
  const tomas = new Map<string, Toma>();
  const series = Object.fromEntries(CLAVES_PARAMETRO.map((k) => [k, [] as Medicion[]])) as Record<
    ClaveParametro,
    Medicion[]
  >;
  const filas = new Map<string, FilaTabla>();
  const fila = (id: string, clave: ClaveParametro | null, nombre: string, unidad: string) => {
    let f = filas.get(id);
    if (!f) {
      f = {
        id,
        clave,
        nombre,
        unidad,
        rango: clave ? textoRangoTabla(clave, config) : null,
        celdas: {},
      };
      filas.set(id, f);
    }
    return f;
  };
  const celda = (f: FilaTabla, toma: string, c: Celda) => {
    (f.celdas[toma] ??= []).push(c);
  };
  const tomaDe = (bateria: string | null, tomadoEn: string, conHora: boolean) => {
    const id = idToma(bateria, tomadoEn);
    const t = tomas.get(id);
    if (!t || Date.parse(tomadoEn) < Date.parse(t.tomadoEn))
      tomas.set(id, { id, tomadoEn, conHora: conHora && (t?.conHora ?? true) });
    return id;
  };

  for (const r of h.fijos ?? []) {
    const toma = tomaDe(r.bateria_id, r.tomado_en, r.con_hora);
    for (const k of CLAVES_PARAMETRO) {
      const bruto = num(r.valores?.[k]);
      if (bruto === null) continue;
      const deUnidad = k === "pcr" ? unidadPcr(r.pcr_unidad, config.pcrUnidad) : null;
      const valor =
        k === "pcr" && deUnidad ? convertirPcr(bruto, deUnidad, config.pcrUnidad) : bruto;
      const convertido = k === "pcr" && deUnidad !== config.pcrUnidad;
      const capturado = convertido
        ? conUnidad(bruto.toLocaleString("es-MX", { maximumFractionDigits: 2 }), deUnidad)
        : null;
      const f = fila(k, k, PARAMETROS[k].nombre, unidadDe(k, config));
      celda(f, toma, {
        texto: formatoValor(k, valor, config),
        valor,
        anulado: !!r.anulado_en,
        motivo: r.anulado_motivo,
        corregido: false,
        otro: false,
        convertido,
      });
      if (!r.anulado_en)
        series[k].push({
          toma,
          tomadoEn: r.tomado_en,
          conHora: r.con_hora,
          valor,
          capturado,
          convertido,
          otro: false,
        });
    }
  }

  const otros = new Map<string, SerieOtro>();
  for (const o of h.otros ?? []) {
    const toma = tomaDe(o.bateria_id, o.tomado_en, o.con_hora);
    const clave = claveDeNombre(o.nombre);
    const unidad = clave ? unidadReconocida(clave, o.unidad) : null;
    const numero = num(o.valor_numero);
    if (clave && unidad !== null && numero !== null) {
      // Reconocido, con número y unidad del parámetro (o convertible): en su línea.
      const valor =
        clave === "pcr" ? convertirPcr(numero, unidad as UnidadPcr, config.pcrUnidad) : numero;
      const convertido = clave === "pcr" && unidad !== config.pcrUnidad;
      const f = fila(clave, clave, PARAMETROS[clave].nombre, unidadDe(clave, config));
      celda(f, toma, {
        texto: formatoValor(clave, valor, config),
        valor,
        anulado: !!o.anulado_en,
        motivo: o.anulado_motivo,
        corregido: !!o.corregido_en,
        otro: true,
        convertido,
      });
      if (!o.anulado_en)
        series[clave].push({
          toma,
          tomadoEn: o.tomado_en,
          conHora: o.con_hora,
          valor,
          capturado: conUnidad(o.valor, o.unidad),
          convertido,
          otro: true,
        });
      continue;
    }
    // Sin clave, o reconocido sin número o con otra unidad: renglón propio por su nombre (y su
    // unidad, si es un reconocido que no cuadra), solo en la tabla; con números, gráfica simple.
    const normal = nombreNormal(o.nombre) || o.nombre.toLowerCase();
    const id = clave ? `otro:${normal}:${(o.unidad ?? "").toLowerCase()}` : `otro:${normal}`;
    const f = fila(id, null, o.nombre, o.unidad ?? "");
    celda(f, toma, {
      texto: o.valor,
      valor: clave ? null : numero,
      anulado: !!o.anulado_en,
      motivo: o.anulado_motivo,
      corregido: !!o.corregido_en,
      otro: true,
      convertido: false,
    });
    if (!clave && numero !== null && !o.anulado_en) {
      let s = otros.get(id);
      if (!s) {
        s = { id, nombre: o.nombre, unidad: o.unidad ?? "", puntos: [] };
        otros.set(id, s);
      }
      s.puntos.push({
        toma,
        tomadoEn: o.tomado_en,
        conHora: o.con_hora,
        valor: numero,
        capturado: null,
        convertido: false,
        otro: true,
      });
    }
  }

  for (const k of CLAVES_PARAMETRO) ordenar(series[k]);
  for (const s of otros.values()) ordenar(s.puntos);
  const orden = (f: FilaTabla) =>
    f.clave ? CLAVES_PARAMETRO.indexOf(f.clave) : CLAVES_PARAMETRO.length;
  return {
    config,
    zona: h.zona ?? null,
    ingresoEn: h.ingreso_en,
    egresoEn: h.egreso_en,
    paciente: h.paciente ?? null,
    cama: h.cama ?? null,
    tomas: ordenar([...tomas.values()]),
    series,
    otros: [...otros.values()]
      .filter((s) => s.puntos.length > 0)
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
    filas: [...filas.values()].sort(
      (a, b) => orden(a) - orden(b) || a.nombre.localeCompare(b.nombre, "es"),
    ),
    cirugias: [...(h.cirugias ?? [])].sort((a, b) => Date.parse(a.en) - Date.parse(b.en)),
    enTexto: h.en_texto ?? [],
  };
}

/** Celda de la tabla con su tendencia: ▴ ▾ respecto a la toma anterior (no anulada) del renglón. */
export function tendenciaEnFila(
  fila: FilaTabla,
  tomas: readonly Toma[],
  toma: string,
): Tendencia | null {
  const i = tomas.findIndex((t) => t.id === toma);
  const actual = fila.celdas[toma]?.find((c) => !c.anulado && c.valor !== null);
  if (!actual || actual.valor === null) return null;
  for (let j = i - 1; j >= 0; j--) {
    const previo = fila.celdas[tomas[j].id]?.find((c) => !c.anulado && c.valor !== null);
    if (previo && previo.valor !== null) return tendencia(actual.valor, previo.valor);
  }
  return null;
}

// ── Periodo y eje de tiempo ─────────────────────────────────────────────────────
export type Periodo = "estancia" | "7d" | "72h";
export const ETIQUETA_PERIODO: Readonly<Record<Periodo, string>> = {
  estancia: "Estancia",
  "7d": "7 días",
  "72h": "72 h",
};

const HORA = 3_600_000;

/** [desde, hasta] en ms. La estancia empieza en el ingreso (o en la toma más vieja, si es antes). */
export function dominioDe(
  periodo: Periodo,
  h: Pick<Historico, "ingresoEn" | "egresoEn" | "tomas">,
  ahora: Date,
): [number, number] {
  const fin = h.egresoEn ? Math.min(Date.parse(h.egresoEn), ahora.getTime()) : ahora.getTime();
  if (periodo === "7d") return [fin - 168 * HORA, fin];
  if (periodo === "72h") return [fin - 72 * HORA, fin];
  const primera = h.tomas.length ? Date.parse(h.tomas[0].tomadoEn) : fin;
  const inicio = Math.min(Date.parse(h.ingresoEn), primera);
  // Al menos un día de ancho para que un solo punto no quede pegado a la orilla.
  return [Math.min(inicio, fin - 24 * HORA), fin];
}

/** Medianoches (en la zona de la unidad) entre desde y hasta, como instantes en ms. */
export function diasDelEje(desde: number, hasta: number, zona: string | null): number[] {
  const r: number[] = [];
  const offset = (t: number) => Date.parse(`${paredEnZona(new Date(t), zona)}Z`) - t;
  let dia = paredEnZona(new Date(desde), zona).slice(0, 10);
  for (let n = 0; n < 400; n++) {
    const base = Date.parse(`${dia}T00:00:00Z`);
    const t = base - offset(base);
    if (t > hasta) break;
    if (t >= desde) r.push(t);
    dia = new Date(base + 36 * HORA).toISOString().slice(0, 10);
  }
  return r;
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** «4 dic» en la zona de la unidad. */
export function diaCorto(t: number | string, zona: string | null): string {
  const p = paredEnZona(new Date(t), zona);
  return `${Number(p.slice(8, 10))} ${MESES[Number(p.slice(5, 7)) - 1]}`;
}

/** «4 dic 06:00» (sin hora si la toma no la tiene). */
export function fechaToma(t: string, conHora: boolean, zona: string | null): string {
  const p = paredEnZona(new Date(t), zona);
  return conHora ? `${diaCorto(t, zona)} ${p.slice(11, 16)}` : diaCorto(t, zona);
}

/** Marcas «bonitas» del eje y (1, 2, 5 × 10ⁿ). */
export function marcasEje(desde: number, hasta: number, cuantas: number): number[] {
  if (!(hasta > desde)) return [desde];
  const paso0 = (hasta - desde) / Math.max(1, cuantas);
  const p = 10 ** Math.floor(Math.log10(paso0));
  const m = paso0 / p;
  const paso = (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p;
  const r: number[] = [];
  for (let v = Math.ceil(desde / paso) * paso; v <= hasta + paso * 1e-9; v += paso)
    r.push(Number(v.toFixed(6)));
  return r;
}

/**
 * Escala del eje y de un parámetro: los puntos, la banda normal y los cortes caben, con un poco
 * de aire. Un rango «hasta X» empieza en 0.
 */
export function escalaY(
  valores: readonly number[],
  rango: Rango | null,
  cortes: readonly number[],
): [number, number] {
  const vs = [...valores, ...cortes];
  if (rango?.min !== null && rango?.min !== undefined) vs.push(rango.min);
  if (rango?.max !== null && rango?.max !== undefined) vs.push(rango.max);
  if (!vs.length) return [0, 1];
  let a = Math.min(...vs);
  let b = Math.max(...vs);
  const aire = (b - a) * 0.12 || Math.abs(b) * 0.2 || 1;
  a = rango && rango.min === null && rango.max !== null ? 0 : Math.max(0, a - aire);
  b += aire;
  return [a, b];
}

// ── Tarjeta del pase y ficha (labs_ultimos de cada renglón del censo) ───────────
export interface UltimoCrudo {
  valor: number;
  unidad: string | null;
  tomado_en: string;
  otro: boolean;
}
export type LabsUltimos = Partial<Record<ClaveParametro, UltimoCrudo[]>>;

export interface UltimoLab {
  clave: ClaveParametro;
  /** En la unidad del servicio (la PCR convertida). */
  valor: number;
  anterior: number | null;
  tomadoEn: string;
  otro: boolean;
}

/** El último valor (y el anterior) de un parámetro, con la PCR en la unidad del servicio. */
export function ultimoLab(
  ultimos: LabsUltimos | null | undefined,
  clave: ClaveParametro,
  cfg: Pick<ConfigLabs, "pcrUnidad">,
): UltimoLab | null {
  const xs = ultimos?.[clave];
  if (!Array.isArray(xs) || !xs.length) return null;
  const valorDe = (x: UltimoCrudo) => {
    const v = Number(x.valor);
    return clave === "pcr" ? convertirPcr(v, unidadPcr(x.unidad, cfg.pcrUnidad), cfg.pcrUnidad) : v;
  };
  return {
    clave,
    valor: valorDe(xs[0]),
    anterior: xs[1] ? valorDe(xs[1]) : null,
    tomadoEn: xs[0].tomado_en,
    otro: !!xs[0].otro,
  };
}

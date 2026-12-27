/**
 * Lector tolerante del Excel del contrato (docs/especificacion/material-de-osteosintesis.md §4.1 y
 * §4.2; etapa 4). Lógica pura: recibe el libro ya leído en el navegador (hojas como tablas de
 * celdas, sin el archivo) y propone hoja, fila de encabezados y qué columna es qué; luego arma los
 * renglones que la jefatura confirma. Aguanta varias hojas (ocultas, de instrumental o de
 * presupuesto), títulos y celdas combinadas antes de la tabla, la partida en una sola celda
 * combinada, la clave partida en tres columnas (grupo, genérico, específico) que a veces pierde
 * los ceros de la izquierda, encabezados abreviados (GPO · GEN · ESP, DESC CB), descripciones muy
 * largas y la fila de totales al final. Sin red y sin IA: reglas fijas sobre los encabezados y sobre los
 * datos que traen debajo; lo que no queda claro se deja sin reconocer para que la jefatura lo señale.
 */

export type Celda = string | number | boolean | null;

/** Rango combinado, filas y columnas desde 0, extremos incluidos. */
export interface Combinada {
  r0: number;
  c0: number;
  r1: number;
  c1: number;
}

export interface HojaLeida {
  nombre: string;
  oculta: boolean;
  /** filas[r][c] desde A1 (r y c desde 0). */
  filas: Celda[][];
  combinadas: Combinada[];
}

export interface LibroLeido {
  hojas: HojaLeida[];
}

export type ClaveColumnas =
  { tipo: "una"; col: number } | { tipo: "tres"; cols: [number, number, number] };

/** Qué columna es qué (índices desde 0; null = no viene). */
export interface Acomodo {
  clave: ClaveColumnas | null;
  descripcion: number | null;
  grupo: number | null;
  region: number | null;
  precio: number | null;
  cantidadMaxima: number | null;
  marca: number | null;
  fabricante: number | null;
  registro: number | null;
}

export type CampoSimple = Exclude<keyof Acomodo, "clave">;

/** Lo que pudo ser y no quedó claro: las columnas posibles de cada campo. Ese campo va sin columna. */
export type Dudas = Partial<Record<keyof Acomodo, number[]>>;

/** Cómo se lee: hoja, fila de encabezados y primera fila de datos (desde 0), y el acomodo. */
export interface Lectura {
  hoja: number;
  encabezado: number;
  datos: number;
  acomodo: Acomodo;
  /** Lo que la jefatura tiene que señalar (o decir que no viene) antes de seguir. */
  dudas?: Dudas;
}

export interface RenglonExcel {
  /** Fila del Excel (desde 1), para decir «Renglón 14». */
  fila: number;
  /**
   * La clave completa, tal como venía («60 · 725 · 1543», «060.725.5338.00.01»); con la terminación en sus propias columnas,
   * ya junta («060.725.5338.00.01»).
   */
  claveExcel: string;
  /** Canónica «060.725.1543», o null si no se pudo armar. */
  clave: string | null;
  descripcion: string;
  grupo: string;
  region: string | null;
  precio: number | null;
  cantidadMaxima: number | null;
  marca: string | null;
  fabricante: string | null;
  registro: string | null;
}

export interface ResultadoLectura {
  renglones: RenglonExcel[];
  /** Fila (desde 1) de los totales que se apartaron, si había. */
  filaTotales: number | null;
  /** Filas (desde 1) con algo escrito que no se leyeron: títulos, notas, totales y lo que les sigue. */
  apartados: number[];
  /** Cuántas claves válidas quedaron después de los totales, sin leer. */
  clavesTrasTotales: number;
  grupos: number;
}

/** Lo que se recuerda por proveedor: con letras, como lo ve la jefatura. */
export interface AcomodoGuardado {
  hoja: string;
  fila: number;
  clave: string[] | null;
  descripcion: string | null;
  grupo: string | null;
  region: string | null;
  precio: string | null;
  cantidadMaxima: string | null;
  marca: string | null;
  fabricante: string | null;
  registro: string | null;
  /** Lo que decía cada encabezado, para reconocer la tabla aunque cambie de hoja o de fila. */
  encabezados?: string[];
}

export const RENGLONES_MAX = 1000;
export const DESCRIPCION_MAX = 2000;
/** Los encabezados se buscan primero en estas filas y, si ahí no están, hasta la segunda. */
const FILAS_A_REVISAR = 40;
export const FILAS_DE_ENCABEZADO = 60;
const GRUPO_MAX = 120;
const SIN_GRUPO = "Grupo único";

export const CAMPOS_SIMPLES: readonly CampoSimple[] = [
  "descripcion",
  "grupo",
  "region",
  "precio",
  "cantidadMaxima",
  "marca",
  "fabricante",
  "registro",
];

export const ETIQUETA_CAMPO: Record<CampoSimple | "clave", string> = {
  clave: "Clave",
  descripcion: "Descripción",
  grupo: "Grupo del contrato",
  region: "Región anatómica",
  precio: "Precio unitario sin IVA",
  cantidadMaxima: "Cantidad máxima",
  marca: "Marca",
  fabricante: "Fabricante",
  registro: "Registro sanitario",
};

// ── Piezas ───────────────────────────────────────────────────────────────────────────────────────
/** 0 → «A», 25 → «Z», 26 → «AA». */
export function letraDeColumna(i: number): string {
  let n = i + 1;
  let s = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/** «AA» → 26; null si no es una columna. */
export function columnaDeLetra(l: string): number | null {
  if (!/^[A-Z]{1,3}$/.test(l)) return null;
  let n = 0;
  for (const ch of l) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** Texto de una celda en una sola línea; "" si está vacía. */
export function textoCelda(v: Celda | undefined): string {
  if (v === null || v === undefined || typeof v === "boolean") return "";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
  return v.replace(/\s+/g, " ").trim();
}

/** Para reconocer encabezados: minúsculas, sin acentos ni signos. */
export function normalizarEncabezado(t: string): string {
  return t
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Copia de las filas con cada rango combinado lleno con su celda de arriba a la izquierda. */
export function rellenarCombinadas(hoja: HojaLeida): Celda[][] {
  const filas = hoja.filas.map((f) => f.slice());
  for (const m of hoja.combinadas) {
    const v = filas[m.r0]?.[m.c0] ?? null;
    if (v === null || v === "") continue;
    for (let r = m.r0; r <= m.r1 && r < filas.length; r++) {
      const fila = filas[r];
      for (let c = m.c0; c <= m.c1; c++) {
        if (fila[c] === null || fila[c] === undefined || fila[c] === "") fila[c] = v;
      }
    }
  }
  return filas;
}

const vacia = (f: Celda[] | undefined) => !f || f.every((v) => textoCelda(v) === "");
const anchoDe = (filas: Celda[][]) => filas.reduce((n, f) => Math.max(n, f.length), 0);

// ── Encabezados ──────────────────────────────────────────────────────────────────────────────────
const tiene = (h: string, ...p: string[]) => p.some((x) => h.includes(x));
/** Las partes de la clave, abreviadas: solo si eso es todo el encabezado («GEN», «CLAVE GEN»). */
const esGen = (h: string) => /^((clave|cve)s? )?gen$/.test(h);
const esEsp = (h: string) => /^((clave|cve)s? )?esp$/.test(h);
const esSubencabezado = (f: Celda[] | undefined) => {
  if (!f) return false;
  const h = f.map((v) => normalizarEncabezado(textoCelda(v)));
  return (
    h.some((t) => t.includes("generico") || t.includes("especifico")) ||
    (h.some(esGen) && h.some(esEsp))
  );
};

/** Los textos de cada columna: los de la fila y, si se pide, también los de la de abajo. */
function textosDe(filas: Celda[][], fila: number, ancho: number, conSub: boolean): string[] {
  const textos: string[] = [];
  for (let c = 0; c < ancho; c++) {
    const a = textoCelda(filas[fila]?.[c]);
    const b = conSub ? textoCelda(filas[fila + 1]?.[c]) : "";
    textos.push(a && b && a !== b ? `${a} ${b}` : a || b);
  }
  return textos;
}
const llevaSub = (filas: Celda[][], fila: number) =>
  !esSubencabezado(filas[fila]) && esSubencabezado(filas[fila + 1]);

/** Cuántas columnas se nombran, de todas las que se buscan. */
const reconocidas = (textos: readonly string[]) =>
  Object.values(reconocerColumnas(textos)).filter((x) => x !== null).length;

const nombraColumna = (t: string) =>
  reconocidas([t]) > 0 || /\b(codigo|concepto|p ?u|unit(ario)?)\b/.test(normalizarEncabezado(t));

/**
 * ¿Es un título de la hoja? Una fila de uno a tres textos que no nombra columnas: un solo texto
 * combinado a lo ancho (y si acaso la fecha al lado), o que no le agrega nada a la fila de abajo, que ya
 * trae los encabezados. Varios encabezados combinados («CLAVE», «DESCRIPCIÓN» y «PRECIO UNITARIO»), o
 * «CLAVE» y «PRECIO» sobre sus partes, no son títulos.
 */
function esTitulo(filas: Celda[][], fila: number, ancho: number): boolean {
  const veces = new Map<string, number>();
  for (const v of filas[fila] ?? []) {
    const t = textoCelda(v);
    if (t) veces.set(t, (veces.get(t) ?? 0) + 1);
  }
  if (veces.size === 0 || veces.size > 3) return false;
  const textos = [...veces.keys()];
  const anchos = textos.filter((t) => (veces.get(t) ?? 0) > 3);
  if (anchos.length) {
    const cortos = textos.filter((t) => (veces.get(t) ?? 0) <= 3);
    return reconocidas(textos) === 0 || (anchos.length === 1 && !cortos.some(nombraColumna));
  }
  return llevaSub(filas, fila)
    ? reconocidas(textosDe(filas, fila, ancho, true)) <=
        reconocidas(textosDe(filas, fila + 1, ancho, false))
    : veces.size === 1;
}

/**
 * Texto de encabezado por columna: la fila y, si la de abajo es «grupo · genérico · específico»,
 * también esa (sin mezclarle el título de la hoja, si la fila elegida es un título).
 */
export function encabezadosDe(
  filas: Celda[][],
  fila: number,
  ancho = anchoDe(filas),
): { textos: string[]; datos: number } {
  const conSub = llevaSub(filas, fila);
  const textos =
    conSub && esTitulo(filas, fila, ancho)
      ? textosDe(filas, fila + 1, ancho, false)
      : textosDe(filas, fila, ancho, conSub);
  return { textos, datos: fila + (conSub ? 2 : 1) };
}

/**
 * Qué columna es qué, SOLO por las palabras del encabezado: dice qué filas parecen encabezados y cuáles
 * van primero. Lo que se propone lo decide `reconocerConDatos`, que además mira los renglones de abajo.
 * Sin abreviaturas, solo cuentan las palabras completas.
 */
export function reconocerColumnas(textos: readonly string[], abreviaturas = true): Acomodo {
  const h = textos.map(normalizarEncabezado);
  const usadas = new Set<number>();
  const primera = (pred: (t: string, i: number) => boolean) => {
    const i = h.findIndex((t, j) => !usadas.has(j) && t !== "" && pred(t, j));
    return i < 0 ? null : i;
  };

  let clave: ClaveColumnas | null = null;
  const trasGrupo = (i: number) => i > 0 && tiene(h[i - 1], "grupo", "gpo", "clave");
  // Completos, como siempre; abreviados («GPO · GEN · ESP»), solo si las tres vienen seguidas.
  let ge = primera((t) => tiene(t, "generico"));
  let es = primera((t) => tiene(t, "especifico"));
  if ((ge === null || es === null || !trasGrupo(ge)) && !abreviaturas) ge = es = null;
  else if (ge === null || es === null || !trasGrupo(ge)) {
    const completo = (t: string, corto: boolean, largo: string) => corto || tiene(t, largo);
    ge = primera(
      (t, i) =>
        trasGrupo(i) &&
        completo(t, esGen(t), "generico") &&
        completo(h[i + 1] ?? "", esEsp(h[i + 1] ?? ""), "especifico"),
    );
    es = ge === null ? null : ge + 1;
  }
  if (ge !== null && es !== null) {
    clave = { tipo: "tres", cols: [ge - 1, ge, es] };
    usadas
      .add(ge - 1)
      .add(ge)
      .add(es);
  }
  if (!clave) {
    const k =
      primera((t) => /\bclave\b/.test(t) || /\bcve\b/.test(t)) ??
      (abreviaturas ? primera((t) => /\bclaves\b/.test(t)) : null);
    if (k !== null) {
      clave = { tipo: "una", col: k };
      usadas.add(k);
    }
  }
  const tomar = (i: number | null) => {
    if (i !== null) usadas.add(i);
    return i;
  };
  const descripcion = tomar(
    primera((t) => tiene(t, "descripcion") && !tiene(t, "sistema", "grupo")) ??
      // «DESC», «DESC CB»; «% DESC» es un descuento.
      primera(
        (t, i) =>
          abreviaturas &&
          /^desc\b/.test(t) &&
          !tiene(t, "sistema", "grupo", "gpo") &&
          !textos[i].includes("%"),
      ) ??
      primera((t) => tiene(t, "descripcion")),
  );
  const grupo = tomar(
    primera((t) => tiene(t, "sistema")) ??
      primera((t) => /\b(grupo|gpo)\b/.test(t)) ??
      primera((t) => tiene(t, "subpartida", "lote", "paquete", "familia")),
  );
  const region = tomar(primera((t) => tiene(t, "region", "anatomic")));
  const precio = tomar(
    primera((t) => tiene(t, "precio", "costo") && tiene(t, "unitario") && !tiene(t, "iva")) ??
      primera((t) => tiene(t, "precio", "costo") && tiene(t, "sin iva")) ??
      primera((t) => tiene(t, "precio") && !tiene(t, "iva", "total")) ??
      primera((t) => /\bp u\b/.test(t)),
  );
  const cantidadMaxima = tomar(primera((t) => tiene(t, "cantidad") && tiene(t, "max")));
  const marca = tomar(primera((t) => /\bmarca\b/.test(t)));
  const fabricante = tomar(primera((t) => tiene(t, "fabricante")));
  const registro = tomar(primera((t) => tiene(t, "registro")));
  return {
    clave,
    descripcion,
    grupo,
    region,
    precio,
    cantidadMaxima,
    marca,
    fabricante,
    registro,
  };
}

/** Qué tan seguro es que esta fila es el encabezado de la tabla. */
export function puntaje(a: Acomodo): number {
  return (
    (a.clave ? (a.clave.tipo === "tres" ? 4 : 3) : 0) +
    (a.descripcion !== null ? 2 : 0) +
    (a.precio !== null ? 2 : 0) +
    (a.grupo !== null ? 1 : 0) +
    (a.region !== null ? 1 : 0)
  );
}

// ── Clave y precio ───────────────────────────────────────────────────────────────────────────────
function digitos(v: Celda | undefined): string {
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? String(Math.round(v)) : "";
  const t = textoCelda(v);
  return /^[\d\s.]+$/.test(t) ? t.replace(/\D/g, "") : "";
}

/** «060.725.5338.00.01»: la clave del catálogo y su terminación, uno o dos pares de dígitos. */
const CON_TERMINACION =
  /^(\d{2,3}\s*[.\-_/ ]\s*\d{2,3}\s*[.\-_/ ]\s*\d{3,4})((?:\s*[.\-_/ ]\s*\d{2}){1,2})$/;

/**
 * La terminación que trae la clave además de lo del catálogo («.00.01»), o null: en su misma celda o en las columnas de
 * `columnasDeTerminacion`.
 */
export function terminacionDe(
  fila: readonly Celda[],
  cols: ClaveColumnas,
  aparte: readonly number[] = [],
): string | null {
  const junta =
    cols.tipo === "una" ? CON_TERMINACION.exec(textoCelda(fila[cols.col]))?.[2].trim() : null;
  if (junta) return junta;
  const partes = aparte.map((c) => textoCelda(fila[c]).match(/\d+/g) ?? []);
  if (!partes.some((p) => p.length)) return null;
  return partes
    .flatMap((p) => (p.length ? p : ["0"]))
    .map((p) => `.${p.padStart(2, "0")}`)
    .join("");
}

/** «GPO · GEN · ESP · DIF · VAR»: diferenciador y variante, junto a la clave. */
const ES_TERMINACION = /(^| )(dif|diferenciador|var|variante|terminacion)$/;

/** Las columnas, junto a la de la clave, que traen su terminación aparte (hasta dos pares de dígitos). */
export function columnasDeTerminacion(filas: Celda[][], l: Lectura): number[] {
  const clave = l.acomodo.clave;
  if (!clave) return [];
  const { textos } = encabezadosDe(filas, l.encabezado);
  const cols: number[] = [];
  let pares = 0;
  for (let c = Math.max(...colsDeClave(clave)) + 1; pares < 2; c++) {
    if (!ES_TERMINACION.test(normalizarEncabezado(textos[c] ?? ""))) break;
    const celdas = filas
      .slice(l.datos)
      .filter((f) => partesDeClave(f, clave))
      .map((f) => textoCelda(f[c]))
      .filter((t) => t);
    if (!celdas.every((t) => /^\d{1,2}(\s*[.\-/ ]\s*\d{1,2})?$/.test(t))) break;
    pares += Math.max(1, ...celdas.map((t) => t.match(/\d+/g)?.length ?? 0));
    if (pares <= 2) cols.push(c);
  }
  return cols;
}

/** Lo que traía cada parte de la clave (grupo, genérico y específico), sin reponer ceros; null si no se arma. */
export function partesDeClave(
  fila: readonly Celda[],
  cols: ClaveColumnas,
): [string, string, string] | null {
  if (cols.tipo === "tres") {
    const [g, ge, e] = cols.cols.map((c) => digitos(fila[c]));
    const ok = g && ge && e && g.length <= 3 && ge.length <= 3 && e.length <= 4;
    return ok ? [g, ge, e] : null;
  }
  const v = fila[cols.col];
  const entera = typeof v === "number" ? String(Math.round(v)) : textoCelda(v);
  const t = CON_TERMINACION.exec(entera)?.[1] ?? entera;
  const m = /^(\d{1,3})\s*[.\-_/ ]\s*(\d{1,3})\s*[.\-_/ ]\s*(\d{1,4})$/.exec(t);
  if (m) return [m[1], m[2], m[3]];
  // Junta: con 9 dígitos, perdió el primer cero.
  return /^\d{9,10}$/.test(t) ? [t.slice(0, -7), t.slice(-7, -4), t.slice(-4)] : null;
}

/** La clave de un renglón: canónica si se pudo, y como venía. */
export function claveDeRenglon(
  fila: readonly Celda[],
  cols: ClaveColumnas,
): { clave: string | null; claveExcel: string } {
  const claveExcel = colsDeClave(cols)
    .map((c) => textoCelda(fila[c]))
    .filter((p) => p)
    .join(" · ");
  const partes = partesDeClave(fila, cols);
  if (!partes) return { clave: null, claveExcel };
  const [g, ge, e] = partes;
  const clave = `${g.padStart(3, "0")}.${ge.padStart(3, "0")}.${e.padStart(4, "0")}`;
  return { clave, claveExcel };
}

/** Precio de una celda: número, o texto «$ 1,234.50» / «1234,5». null si no es un precio. */
export function precioDeCelda(v: Celda | undefined): number | null {
  let n: number;
  if (typeof v === "number") n = v;
  else {
    let s = textoCelda(v).replace(/[\s$]/g, "");
    if (!s) return null;
    if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(",", ".");
    else s = s.replace(/,/g, "");
    if (!/^\d+(\.\d+)?$/.test(s)) return null;
    n = Number(s);
  }
  if (!Number.isFinite(n) || n < 0 || n >= 1e12) return null;
  return Math.round(n * 100) / 100;
}

function enteroDeCelda(v: Celda | undefined): number | null {
  const p = precioDeCelda(v);
  return p === null ? null : Math.round(p);
}

// ── Proponer y leer ──────────────────────────────────────────────────────────────────────────────
// ── Reconocer con los datos de abajo ─────────────────────────────────────────────────────────────
/** Renglones que se miran debajo del encabezado para saber qué trae cada columna. */
const MUESTRA_MAX = 500;
/** Columnas que nombran otra cosa que la de este contrato: solo cuentan si no hay otra. */
const ES_SEGUNDA =
  /\b(anterior(es)?|previ[oa]s?|referencia|mercado|lista|investigacion|sustituida|alternas?|equivalentes?|proveedor)\b/;
const DESCRIPCION_PROPIA =
  /^descripcion(es)?( (completa|tecnica|larga|amplia|generica|oficial|cb|cuadro basico|sai))*$|^descripcion( general| completa)? (de la |del |de los |de )?(clave|bien|articulo|insumo|producto|material|cb|cuadro basico|pieza|renglon)(e?s)?\b/;
const DESCRIPCION_AJENA =
  /sistema|grupo|\bgpo\b|unidad|medida|presentacion|\bmarca\b|region|partida|\blote\b|paquete|familia|servicio|procedimiento|\bcorta\b|\bbreve\b/;

/** Renglones de datos: con al menos dos textos distintos (ni en blanco ni títulos) y sin los totales. */
function muestraDe(filas: Celda[][], datos: number): Celda[][] {
  const m: Celda[][] = [];
  for (let r = datos; r < filas.length && m.length < MUESTRA_MAX; r++) {
    const f = filas[r];
    const textos = new Set((f ?? []).map((v) => textoCelda(v)).filter((t) => t));
    if (textos.size > 1 && ![...textos].some((t) => ES_TOTAL.test(normalizarEncabezado(t))))
      m.push(f);
  }
  return m;
}

/** La fila debajo del encabezado, si solo trae más encabezado («UNITARIO» y «TOTAL» bajo «PRECIO»). */
function subtextosDe(filas: Celda[][], datos: number): string[] {
  const t = (filas[datos] ?? []).map((v) => textoCelda(v));
  const llenos = t.filter((x) => x);
  const soloTexto = llenos.length > 0 && llenos.every((x) => !/\d/.test(x));
  return soloTexto && (llenos.length < 3 || new Set(llenos).size > 1) ? t : [];
}

/** ¿De verdad parece una clave 3-3-4? Una fecha o un conteo se dejan armar, pero no lo son. */
function claveFormada(f: readonly Celda[], cols: ClaveColumnas): string | null {
  const { clave, claveExcel } = claveDeRenglon(f, cols);
  if (!clave) return null;
  if (cols.tipo === "una")
    return /^\d{1,2}\s*[.\-_/ ]\s*\d{1,2}\s*[.\-_/ ]\s*(19|20)\d\d(\s*[.\-_/ ]\s*\d\d){0,2}$/.test(
      claveExcel,
    )
      ? null
      : clave;
  const d = cols.cols.map((c) => digitos(f[c]).length);
  return d[0] >= 2 && d[0] + d[1] + d[2] >= 5 ? clave : null;
}

/**
 * Qué columna es qué: el encabezado dice cuáles pueden ser y los renglones de abajo, cuál es. Si quedan
 * dos o más que no traen lo mismo, o solo una dudosa («PRECIO MÁXIMO»), el campo va sin columna y las
 * posibles quedan en `dudas`: nunca se adivina en silencio.
 */
function reconocerConDatos(
  textos: readonly string[],
  filas: Celda[][],
  datos: number,
): { acomodo: Acomodo; dudas: Dudas } {
  const m = muestraDe(filas, datos);
  const sub = subtextosDe(filas, datos).map(normalizarEncabezado);
  const solo = textos.map(normalizarEncabezado);
  /** Con lo que diga la fila de abajo, para distinguir lo que va bajo un mismo encabezado. */
  const h = solo.map((t, i) => (t && sub[i] && sub[i] !== t ? `${t} ${sub[i]}` : t));
  const acomodo = reconocerColumnas(textos);
  const dudas: Dudas = {};
  const usadas = new Set<number>();
  const cuales = (pred: (t: string, i: number) => boolean, de = h) =>
    de.flatMap((t, i) => (t && !usadas.has(i) && pred(t, i) ? [i] : []));
  const llenas = (c: number) => m.filter((f) => textoCelda(f[c]) !== "");
  const cuantas = (c: number, pred: (v: Celda, f: Celda[]) => boolean) =>
    m.reduce((n, f) => n + (textoCelda(f[c]) !== "" && pred(f[c], f) ? 1 : 0), 0);
  const mayoria = (c: number, pred: (v: Celda, f: Celda[]) => boolean) => {
    const n = llenas(c).length;
    return n > 0 && cuantas(c, pred) * 2 >= n;
  };
  const distintos = (c: number) => new Set(llenas(c).map((f) => textoCelda(f[c]))).size;

  /** De varias posibles: las que traen algo que sirve, y una sola vez las que traen lo mismo. */
  const depurar = (cols: number[], valor: (f: Celda[], c: number) => string) => {
    const utiles = cols.filter((c) => m.some((f) => valor(f, c) !== ""));
    const lista: number[] = [];
    for (const c of utiles.length ? utiles : cols) {
      const igual = (a: number) => {
        const con = m.filter((f) => valor(f, a) || valor(f, c));
        return con.filter((f) => valor(f, a) === valor(f, c)).length >= con.length * 0.9;
      };
      if (!lista.some(igual)) lista.push(c);
    }
    return lista;
  };
  const elegir = (campo: CampoSimple, cols: number[], valor: (f: Celda[], c: number) => string) => {
    const lista = depurar(cols, valor);
    if (lista.length > 1) dudas[campo] = lista;
    return lista.length === 1 ? lista[0] : null;
  };
  const enTexto = (f: Celda[], c: number) => normalizarEncabezado(textoCelda(f[c]));
  const enPrecio = (f: Celda[], c: number) => String(precioDeCelda(f[c]) ?? "");

  // ── Clave ──
  const formadas = (k: ClaveColumnas) => m.filter((f) => claveFormada(f, k)).length;
  const tresFormadas = (cols: [number, number, number]) => {
    const con = m.filter((f) => cols.some((c) => textoCelda(f[c]) !== ""));
    const grupos = new Set(con.map((f) => digitos(f[cols[0]]))).size;
    return (
      formadas({ tipo: "tres", cols }) * 2 >= con.length &&
      con.length > 0 &&
      (con.length < 4 || grupos * 2 <= con.length)
    );
  };
  const enClave = (f: Celda[], c: number) => claveFormada(f, { tipo: "una", col: c }) ?? "";
  const buena = (c: number) => mayoria(c, (_, f) => enClave(f, c) !== "");
  const fuertes = cuales((t) => /\b(clave|cve)\b/.test(t), solo);
  const flojas = cuales((t) => /\b(claves|codigo)\b/.test(t) && !/\b(clave|cve)\b/.test(t), solo);
  const claves = [
    fuertes.filter((c) => buena(c) && !ES_SEGUNDA.test(h[c])),
    flojas.filter((c) => buena(c) && !ES_SEGUNDA.test(h[c])),
    [...fuertes, ...flojas].filter((c) => buena(c)),
  ].find((x) => x.length);
  const tres = acomodo.clave?.tipo === "tres" ? acomodo.clave : null;
  const completas = !!tres && tiene(solo[tres.cols[1]], "generico");
  // Las tres seguidas, aunque cada una venga combinada en varias columnas.
  const otroTexto = (c: number, paso: 1 | -1) => {
    let i = c + paso;
    while (solo[i] === solo[c]) i += paso;
    return i;
  };
  const trio = cuales((t) => esGen(t) || tiene(t, "generico"), solo)
    .filter((c) => solo[c - 1] !== solo[c])
    .flatMap((c) => {
      const grupos: [number, number, number][] = [];
      for (let g = c - 1; g >= 0 && solo[g] === solo[c - 1]; g--)
        grupos.unshift([g, c, otroTexto(c, 1)]);
      return grupos;
    })
    .find(
      ([g, c, e]) =>
        tiene(solo[g] ?? "", "grupo", "gpo", "clave") &&
        (esEsp(solo[e] ?? "") || tiene(solo[e] ?? "", "especifico")) &&
        tresFormadas([g, c, e]),
    );
  // «CLAVE» combinada sobre sus tres partes.
  const partida = fuertes.find(
    (c) => solo[c + 1] === solo[c] && solo[c + 2] === solo[c] && tresFormadas([c, c + 1, c + 2]),
  );
  acomodo.clave = null;
  if (tres && (completas ? formadas(tres) > 0 || !claves : tresFormadas(tres.cols)))
    acomodo.clave = tres;
  else if (trio) acomodo.clave = { tipo: "tres", cols: trio };
  else if (claves) {
    const lista = depurar(claves, enClave);
    if (lista.length === 1) acomodo.clave = { tipo: "una", col: lista[0] };
    else dudas.clave = lista;
  } else if (partida !== undefined)
    acomodo.clave = { tipo: "tres", cols: [partida, partida + 1, partida + 2] };
  else if (fuertes.length) {
    // Ninguna trae claves en la mayoría: la que más; que casi no salgan se dice antes de seguir.
    const n = (c: number) => formadas({ tipo: "una", col: c });
    acomodo.clave = { tipo: "una", col: fuertes.reduce((a, c) => (n(c) > n(a) ? c : a)) };
  }
  /** Tomada, con las que solo repiten su encabezado porque viene combinado. */
  const usar = (c: number | null) => {
    if (c === null) return;
    usadas.add(c);
    const repite = (i: number) =>
      h[c] !== "" &&
      h[i] === h[c] &&
      m.every((f) => !textoCelda(f[i]) || textoCelda(f[i]) === textoCelda(f[c]));
    for (const paso of [1, -1] as const) for (let i = c + paso; repite(i); i += paso) usadas.add(i);
  };
  colsDeClave(acomodo.clave).forEach(usar);

  // ── Descripción ──
  const esTexto = (c: number) =>
    !llenas(c).length || mayoria(c, (v) => /\p{L}{3}/u.test(textoCelda(v)));
  const variada = (c: number) => llenas(c).length > 2 && distintos(c) >= llenas(c).length * 0.8;
  const conNombre = cuales((t) => tiene(t, "descripcion")).filter(esTexto);
  const propias = conNombre.filter((c) => DESCRIPCION_PROPIA.test(h[c]) && !ES_SEGUNDA.test(h[c]));
  const otras = conNombre.filter((c) => !DESCRIPCION_AJENA.test(h[c]) && !ES_SEGUNDA.test(h[c]));
  // «DESC» también es descuento: solo si abajo hay textos de verdad.
  const cortas = cuales(
    (t, i) => /^desc\b/.test(t) && !tiene(t, "sistema", "grupo", "gpo") && !textos[i].includes("%"),
  ).filter(
    (c) =>
      mayoria(c, (v) => {
        const t = textoCelda(v);
        return (t.match(/\p{L}/gu)?.length ?? 0) >= 6 && !/%|descuento|^(sin|no|con) desc/i.test(t);
      }) &&
      (llenas(c).length < 3 || distintos(c) > 1),
  );
  const descripciones = [propias, otras, cortas].find((x) => x.length) ?? conNombre;
  acomodo.descripcion = elegir("descripcion", descripciones, enTexto);
  // La del sistema o la de la unidad se repite: no es la de la clave.
  if (
    acomodo.descripcion !== null &&
    descripciones === conNombre &&
    !variada(acomodo.descripcion)
  ) {
    dudas.descripcion = [acomodo.descripcion];
    acomodo.descripcion = null;
  }
  usar(acomodo.descripcion);

  // ── Grupo y región: por sus palabras, sin las columnas ya tomadas ──
  const primera = (...preds: ((t: string, i: number) => boolean)[]) => {
    for (const p of preds) {
      const c = cuales(p, solo)[0];
      if (c !== undefined) {
        usar(c);
        return c;
      }
    }
    return null;
  };
  acomodo.grupo = primera(
    (t) => tiene(t, "sistema"),
    // «GPO» con números es el grupo de la clave («060»), no el del contrato.
    (t, i) => /\bgrupo\b/.test(t) || (/\bgpo\b/.test(t) && !mayoria(i, (v) => digitos(v) !== "")),
    (t) => tiene(t, "subpartida", "lote", "paquete", "familia"),
  );
  acomodo.region = primera((t) => tiene(t, "region", "anatomic"));

  // ── Precio: el unitario sin IVA, si el encabezado lo dice; nunca un máximo, un mínimo ni un total ──
  const total = (t: string) => /total/.test(t);
  const extremo = (t: string) => /\b(max|min|maxim[oa]s?|minim[oa]s?|tope|techo)\b/.test(t);
  const iva = (t: string) => /\b(iva|i v a)\b/.test(t);
  const sinIva = (t: string, i: number) =>
    iva(t) &&
    (/\b(sin|antes de|mas|no incluye|s)\b.*\bi ?v ?a\b/.test(t) || /\+\s*i/i.test(textos[i]));
  const conIva = (t: string, i: number) => iva(t) && !sinIva(t, i);
  const clara = (t: string, i: number) =>
    !total(t) && !extremo(t) && !conIva(t, i) && !ES_SEGUNDA.test(t);
  const unitario = (t: string) =>
    /\bp ?u\b|\bp unit|^unitario\b/.test(t) ||
    (/precio|costo|importe|valor|monto/.test(t) &&
      /\bunit|\bpor (pieza|pza|unidad)\b|\bc u\b/.test(t));
  const unitarios = cuales((t, i) => unitario(t) && clara(t, i));
  const sueltos = cuales((t, i) => tiene(t, "precio") && clara(t, i));
  const masClaros = (cols: number[]) => {
    const sin = cols.filter((c) => sinIva(h[c], c));
    return sin.length ? sin : cols;
  };
  const posibles = cuales(
    (t, i) =>
      (tiene(t, "precio", "costo") || unitario(t)) &&
      !total(t) &&
      !/\bdesc/.test(t) &&
      (!llenas(i).length || cuantas(i, (v) => precioDeCelda(v) !== null) > 0),
  );
  if (unitarios.length) acomodo.precio = elegir("precio", masClaros(unitarios), enPrecio);
  else {
    // Sin uno que diga «unitario»: el que diga «sin IVA», o el único precio que haya.
    const rivales = sueltos.some((c) => sinIva(h[c], c))
      ? []
      : posibles.filter((c) => !conIva(h[c], c) && !sueltos.includes(c));
    acomodo.precio = elegir("precio", [...masClaros(sueltos), ...rivales], enPrecio);
    if (acomodo.precio !== null && !sueltos.includes(acomodo.precio)) {
      dudas.precio = [acomodo.precio];
      acomodo.precio = null;
    } else if (acomodo.precio === null && !dudas.precio && posibles.length) dudas.precio = posibles;
  }
  usar(acomodo.precio);

  // ── Cantidad máxima: dos que no traen lo mismo, o un «MÁXIMO» que no dice de qué, se preguntan ──
  const conMax = cuales((t) => /\bcant/.test(t) && tiene(t, "max"));
  const max = cuales((t) => /^(max|maxim[oa]s?)$/.test(t)).filter((c) =>
    mayoria(c, (v) => precioDeCelda(v) !== null),
  );
  acomodo.cantidadMaxima = elegir("cantidadMaxima", conMax, enPrecio);
  if (!conMax.length && max.length) dudas.cantidadMaxima = max;
  usar(acomodo.cantidadMaxima);
  acomodo.marca = primera((t) => /\bmarca\b/.test(t));
  acomodo.fabricante = primera((t) => tiene(t, "fabricante"));
  acomodo.registro = primera((t) => tiene(t, "registro"));
  return { acomodo, dudas };
}

/** Las columnas de la clave (una, tres o ninguna). */
export const colsDeClave = (k: ClaveColumnas | null): number[] =>
  !k ? [] : k.tipo === "una" ? [k.col] : [...k.cols];

const lecturaDe = (
  hoja: number,
  encabezado: number,
  datos: number,
  x: { acomodo: Acomodo; dudas: Dudas },
): Lectura => ({
  hoja,
  encabezado,
  datos,
  acomodo: x.acomodo,
  ...(Object.keys(x.dudas).length ? { dudas: x.dudas } : {}),
});

const ES_TOTAL = /^(gran )?(sub)?total(es)?\b|^importe total\b|^suma\b|^total general\b/;

function clavesEnDatos(filas: Celda[][], datos: number, a: Acomodo): number {
  if (!a.clave) return 0;
  let n = 0;
  for (let r = datos; r < Math.min(filas.length, datos + 30); r++) {
    if (filas[r] && claveDeRenglon(filas[r], a.clave).clave) n++;
  }
  return n;
}

/** ¿Salen tan pocas claves que no parece la columna de la clave? */
const casiNinguna = (validas: number, renglones: number) =>
  validas === 0 || validas * 5 < renglones;

/**
 * Hoja, fila de encabezados y acomodo más probables. null si ninguna hoja parece la tabla. Primero las
 * que sí sacan claves de sus renglones (así un resumen con conteos no le gana a la tabla), y entre
 * ellas las hojas a la vista; una oculta, solo si en ellas no hay tabla.
 */
export function proponerLectura(libro: LibroLeido): Lectura | null {
  interface Candidata {
    l: Lectura;
    p: number;
    claves: number;
    /** Se reconoce con palabras completas, sin abreviaturas. */
    completa: boolean;
    sirve: boolean;
  }
  const vistas = new Map<string, Candidata[]>();
  const candidatas = (ocultas: boolean, desde: number, hasta: number) => {
    const cual = `${ocultas}-${desde}`;
    const ya = vistas.get(cual);
    if (ya) return ya;
    const lista: Candidata[] = [];
    vistas.set(cual, lista);
    libro.hojas.forEach((h, i) => {
      if (h.oculta !== ocultas) return;
      const filas = rellenarCombinadas(h);
      const ancho = anchoDe(filas);
      for (let r = desde; r < Math.min(filas.length, hasta); r++) {
        if (vacia(filas[r]) || esTitulo(filas, r, ancho)) continue;
        const { textos, datos } = encabezadosDe(filas, r, ancho);
        const n = textos.map(normalizarEncabezado);
        if (!n.some((t) => /\b(claves?|cve|codigo|gen|generico)\b/.test(t))) continue;
        const x = reconocerConDatos(textos, filas, datos);
        const clave: ClaveColumnas | null =
          x.acomodo.clave ?? (x.dudas.clave ? { tipo: "una", col: x.dudas.clave[0] } : null);
        if (!clave) continue;
        const palabras = reconocerColumnas(textos, false);
        const completa =
          palabras.clave !== null && palabras.descripcion !== null && puntaje(palabras) >= 5;
        const p = completa
          ? puntaje(palabras)
          : puntaje({ ...x.acomodo, clave }) +
            (x.dudas.descripcion ? 2 : 0) +
            (x.dudas.precio ? 2 : 0);
        if (p < 5) continue;
        const m = muestraDe(filas, datos);
        const claves = m.filter((f) => claveFormada(f, clave)).length;
        const escritas = m.filter((f) => claveDeRenglon(f, clave).claveExcel).length;
        // La misma tabla con y sin la fila de arriba: la que nombra más columnas.
        const otra = lista.at(-1);
        const nitidez = (y: Pick<Lectura, "acomodo" | "dudas">) =>
          puntaje(y.acomodo) + Object.keys(y.dudas ?? {}).length * 0.9;
        if (otra && otra.l.hoja === i && otra.l.datos === datos) {
          if (nitidez(otra.l) >= nitidez(x)) continue;
          lista.pop();
        }
        lista.push({
          l: lecturaDe(i, r, datos, x),
          p: p * 100 + clavesEnDatos(filas, datos, { ...x.acomodo, clave }),
          claves,
          completa,
          sirve: !casiNinguna(claves, escritas),
        });
      }
    });
    return lista;
  };
  const primeraMejor = (l: Candidata[]) =>
    l.reduce<Candidata | null>((a, x) => (a && a.p >= x.p ? a : x), null);
  const buscar = (ocultas: boolean, sirve: boolean): Lectura | null => {
    for (const [desde, hasta] of [
      [0, FILAS_A_REVISAR],
      [FILAS_A_REVISAR, FILAS_DE_ENCABEZADO],
    ]) {
      const l = candidatas(ocultas, desde, hasta).filter((x) => x.sirve === sirve);
      const plena = primeraMejor(l.filter((x) => x.completa));
      const corta = primeraMejor(l.filter((x) => !x.completa));
      // Con abreviaturas, solo si dice lo mismo o más y saca más claves (o es la misma tabla).
      const gana =
        plena && corta
          ? corta.p >= plena.p && (corta.claves > plena.claves || corta.l.hoja === plena.l.hoja)
          : !plena;
      const mejor = gana ? corta : plena;
      if (mejor) return mejor.l;
    }
    return null;
  };
  return buscar(false, true) ?? buscar(true, true) ?? buscar(false, false) ?? buscar(true, false);
}

/** Lectura con la hoja y fila dadas (la jefatura las cambió): reconoce las columnas de nuevo. */
export function lecturaEn(libro: LibroLeido, hoja: number, encabezado: number): Lectura {
  const filas = rellenarCombinadas(libro.hojas[hoja]);
  const { textos, datos } = encabezadosDe(filas, encabezado);
  return lecturaDe(hoja, encabezado, datos, reconocerConDatos(textos, filas, datos));
}

/** La lectura con una columna señalada por la jefatura (o «No viene», null): ya no hay duda en ella. */
export function senalar(l: Lectura, cambio: Partial<Acomodo>): Lectura {
  const dudas = Object.fromEntries(
    Object.entries(l.dudas ?? {}).filter(([campo]) => !(campo in cambio)),
  ) as Dudas;
  return lecturaDe(l.hoja, l.encabezado, l.datos, {
    acomodo: { ...l.acomodo, ...cambio },
    dudas,
  });
}

/** Los encabezados de la lectura, para los selectores («E · CLAVE GRUPO»). */
export function columnasDe(libro: LibroLeido, l: Lectura): { indice: number; texto: string }[] {
  const filas = rellenarCombinadas(libro.hojas[l.hoja]);
  const { textos } = encabezadosDe(filas, l.encabezado);
  const ancho = Math.max(textos.length, anchoDe(filas.slice(l.datos, l.datos + 30)));
  return Array.from({ length: ancho }, (_, i) => ({ indice: i, texto: textos[i] ?? "" }));
}

const COLUMNA_DE: Record<keyof Acomodo, string> = {
  clave: "de la clave",
  descripcion: "de la descripción",
  grupo: "del grupo del contrato",
  region: "de la región anatómica",
  precio: "del precio",
  cantidadMaxima: "de la cantidad máxima",
  marca: "de la marca",
  fabricante: "del fabricante",
  registro: "del registro sanitario",
};

/** Lo que hay que señalar: la clave y la descripción si no están, y lo que quedó en duda. */
export function camposPorSenalar(l: Pick<Lectura, "acomodo" | "dudas">): (keyof Acomodo)[] {
  return (["clave", ...CAMPOS_SIMPLES] as const).filter(
    (c) =>
      l.acomodo[c] === null && (c === "clave" || c === "descripcion" || l.dudas?.[c] !== undefined),
  );
}

/** «de la clave y la del precio», para seguir a «la columna»; null si no falta nada. */
export function faltaParaLeer(l: Pick<Lectura, "acomodo" | "dudas">): string | null {
  const partes = camposPorSenalar(l).map((c, i) => `${i ? "la " : ""}${COLUMNA_DE[c]}`);
  const ultima = partes.pop();
  if (!ultima) return null;
  return partes.length ? `${partes.join(", ")} y ${ultima}` : ultima;
}

/** Por qué no se puede seguir con esta lectura («Así está bien»); null si se puede. */
export function impideSeguir(l: Lectura, leido: ResultadoLectura): string | null {
  const falta = faltaParaLeer(l);
  if (falta) return `Falta señalar la columna ${falta}`;
  const total = leido.renglones.length;
  if (!total) return "Con esas columnas no sale ningún renglón con clave";
  return leido.renglones.some((r) => r.clave)
    ? null
    : "Ningún renglón sale con una clave válida: revisa la columna de la clave";
}

/**
 * Salen pocas claves válidas: se avisa y se puede seguir (el libro puede traer muchos renglones sin
 * clave, y señalar otra columna no lo arregla). null si no hace falta o si `impideSeguir` ya lo dice.
 */
export function avisoDePocasClaves(l: Lectura, leido: ResultadoLectura): string | null {
  const total = leido.renglones.length;
  const validas = leido.renglones.filter((r) => r.clave).length;
  if (impideSeguir(l, leido) || !casiNinguna(validas, total)) return null;
  return `Solo ${validas} de ${total} renglones ${validas === 1 ? "sale" : "salen"} con una clave válida: revisa que la columna sea la correcta`;
}

const FILAS_A_DECIR = 5;

/** «Se saltaron 7 renglones sin clave (títulos, notas o totales): filas 4, 9, 12, 20, 31 y 2 más.» */
export function avisoDeSaltados(leido: ResultadoLectura): string | null {
  const n = leido.apartados.length;
  if (!n) return null;
  const sinClave = leido.clavesTrasTotales ? "" : " sin clave (títulos, notas o totales)";
  const dichas = leido.apartados.slice(0, FILAS_A_DECIR).map(String);
  if (n > FILAS_A_DECIR) dichas.push(`${n - FILAS_A_DECIR} más`);
  const ultima = dichas.pop();
  const filas = dichas.length ? `${dichas.join(", ")} y ${ultima}` : ultima;
  return n === 1
    ? `Se saltó 1 renglón${sinClave}: la fila ${filas}.`
    : `Se saltaron ${n} renglones${sinClave}: filas ${filas}.`;
}

/** Los renglones de la tabla con el acomodo confirmado. */
export function leerRenglones(libro: LibroLeido, l: Lectura): ResultadoLectura {
  const hoja = libro.hojas[l.hoja];
  const filas = rellenarCombinadas(hoja);
  const a = l.acomodo;
  const renglones: RenglonExcel[] = [];
  let filaTotales: number | null = null;
  const apartados: number[] = [];
  let clavesTrasTotales = 0;
  let grupoActual = "";
  let regionActual = "";
  let titulo = "";
  if (!a.clave) return { renglones, filaTotales, apartados, clavesTrasTotales, grupos: 0 };
  const aparte = columnasDeTerminacion(filas, l);
  for (let r = l.datos; r < filas.length; r++) {
    const f = filas[r] ?? [];
    if (vacia(f)) continue;
    const { clave, claveExcel: escrita } = claveDeRenglon(f, a.clave);
    const terminacion = clave && aparte.length ? terminacionDe(f, a.clave, aparte) : null;
    const claveExcel =
      terminacion && !terminacionDe(f, a.clave) ? `${clave}${terminacion}` : escrita;
    const descripcion = a.descripcion !== null ? textoCelda(f[a.descripcion]) : "";
    const precio = a.precio !== null ? precioDeCelda(f[a.precio]) : null;
    if (!clave) {
      const textos = f.map((v) => normalizarEncabezado(textoCelda(v))).filter((t) => t);
      if (textos.some((t) => ES_TOTAL.test(t))) {
        apartados.push(r + 1);
        if (renglones.length) {
          filaTotales = r + 1;
          break;
        }
        continue;
      }
      // Un título dentro de la tabla («MIEMBRO TORÁCICO»): sin clave, sin precio.
      if (!claveExcel || (precio === null && !/\d/.test(claveExcel))) {
        const distintos = new Set(f.map((v) => textoCelda(v)).filter((t) => t));
        if (distintos.size === 1) titulo = [...distintos][0];
        apartados.push(r + 1);
        continue;
      }
    }
    const g = a.grupo !== null ? textoCelda(f[a.grupo]) : "";
    if (g) grupoActual = g;
    const reg = a.region !== null ? textoCelda(f[a.region]) : "";
    if (reg) regionActual = reg;
    const texto = (c: number | null, max: number) =>
      c === null ? null : textoCelda(f[c]).slice(0, max) || null;
    renglones.push({
      fila: r + 1,
      claveExcel: claveExcel.slice(0, 60),
      clave,
      descripcion: descripcion.slice(0, DESCRIPCION_MAX),
      grupo: (grupoActual || titulo || regionActual || SIN_GRUPO).slice(0, GRUPO_MAX),
      region: regionActual ? regionActual.slice(0, 120) : null,
      precio,
      cantidadMaxima: a.cantidadMaxima !== null ? enteroDeCelda(f[a.cantidadMaxima]) : null,
      marca: texto(a.marca, 120),
      fabricante: texto(a.fabricante, 120),
      registro: texto(a.registro, 60),
    });
  }
  for (let r = filaTotales ?? filas.length; r < filas.length; r++) {
    if (vacia(filas[r])) continue;
    apartados.push(r + 1);
    if (claveFormada(filas[r], a.clave)) clavesTrasTotales++;
  }
  return {
    renglones,
    filaTotales,
    apartados,
    clavesTrasTotales,
    grupos: new Set(renglones.map((x) => normalizarEncabezado(x.grupo))).size,
  };
}

// ── Recordar el acomodo por proveedor ────────────────────────────────────────────────────────────
const ENCABEZADO_MAX = 36;
const COLUMNAS_MAX = 80;
/** Para comparar encabezados de un contrato a otro: sin acentos, signos ni el año. */
const encabezadosParaComparar = (textos: readonly string[]) =>
  textos.slice(0, COLUMNAS_MAX).map((t) =>
    normalizarEncabezado(t)
      .replace(/\b20\d\d\b/g, "")
      .replace(/ +/g, " ")
      .trim()
      .slice(0, ENCABEZADO_MAX)
      .trim(),
  );
const letraONulo = (i: number | null) => (i === null ? null : letraDeColumna(i));

export function acomodoParaGuardar(libro: LibroLeido, l: Lectura): AcomodoGuardado {
  const a = l.acomodo;
  const hoja = libro.hojas[l.hoja];
  return {
    hoja: hoja?.nombre ?? "",
    fila: l.encabezado + 1,
    clave: a.clave
      ? a.clave.tipo === "una"
        ? [letraDeColumna(a.clave.col)]
        : a.clave.cols.map(letraDeColumna)
      : null,
    descripcion: letraONulo(a.descripcion),
    grupo: letraONulo(a.grupo),
    region: letraONulo(a.region),
    precio: letraONulo(a.precio),
    cantidadMaxima: letraONulo(a.cantidadMaxima),
    marca: letraONulo(a.marca),
    fabricante: letraONulo(a.fabricante),
    registro: letraONulo(a.registro),
    encabezados: hoja
      ? encabezadosParaComparar(encabezadosDe(rellenarCombinadas(hoja), l.encabezado).textos)
      : [],
  };
}

/** Lo guardado (de la base, sin confiar en su forma) → AcomodoGuardado o null. */
export function acomodoGuardadoDe(v: unknown): AcomodoGuardado | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const letra = (x: unknown) => (typeof x === "string" && columnaDeLetra(x) !== null ? x : null);
  if (typeof o.hoja !== "string" || typeof o.fila !== "number" || !Number.isInteger(o.fila))
    return null;
  const clave =
    Array.isArray(o.clave) && (o.clave.length === 1 || o.clave.length === 3)
      ? o.clave.map(letra)
      : null;
  // Lo guardado antes de recordar los encabezados no los trae.
  const encabezados =
    Array.isArray(o.encabezados) &&
    o.encabezados.length <= COLUMNAS_MAX &&
    o.encabezados.every((x) => typeof x === "string" && x.length <= ENCABEZADO_MAX)
      ? (o.encabezados as string[])
      : null;
  return {
    hoja: o.hoja,
    fila: o.fila,
    clave: clave && clave.every((x) => x !== null) ? (clave as string[]) : null,
    descripcion: letra(o.descripcion),
    grupo: letra(o.grupo),
    region: letra(o.region),
    precio: letra(o.precio),
    cantidadMaxima: letra(o.cantidadMaxima),
    marca: letra(o.marca),
    fabricante: letra(o.fabricante),
    registro: letra(o.registro),
    ...(encabezados ? { encabezados } : {}),
  };
}

/**
 * El acomodo que se usó la vez pasada con esta empresa, en la tabla de este libro que trae los mismos
 * encabezados en las columnas que se señalaron, aunque la hoja se llame distinto o la fila se haya
 * movido. Si no está y el libro tampoco se reconoce solo, en la misma hoja y fila se usan solo las
 * columnas cuyo encabezado no cambió; las demás quedan en duda, para señalarlas. Lo guardado sin
 * encabezados no se puede comprobar: no se usa. null: se propone de nuevo.
 */
export function lecturaGuardada(libro: LibroLeido, g: AcomodoGuardado): Lectura | null {
  const guardados = g.encabezados;
  if (!g.clave || !g.descripcion || !guardados) return null;
  const col = (x: string | null) => (x === null ? null : columnaDeLetra(x));
  const cols = g.clave.map((x) => columnaDeLetra(x) as number);
  const acomodo: Acomodo = {
    clave:
      cols.length === 1
        ? { tipo: "una", col: cols[0] }
        : { tipo: "tres", cols: [cols[0], cols[1], cols[2]] },
    descripcion: col(g.descripcion),
    grupo: col(g.grupo),
    region: col(g.region),
    precio: col(g.precio),
    cantidadMaxima: col(g.cantidadMaxima),
    marca: col(g.marca),
    fabricante: col(g.fabricante),
    registro: col(g.registro),
  };
  let mejor: { l: Lectura; p: number } | null = null;
  let mismoLugar: Lectura | null = null;
  libro.hojas.forEach((h, hoja) => {
    const filas = rellenarCombinadas(h);
    const ancho = anchoDe(filas);
    const propia = h.nombre === g.hoja;
    const revisar = Array.from(
      { length: Math.min(filas.length, FILAS_DE_ENCABEZADO) },
      (_, r) => r,
    );
    if (g.fila > FILAS_DE_ENCABEZADO && g.fila <= filas.length) revisar.push(g.fila - 1);
    for (const r of revisar) {
      const aqui = propia && r === g.fila - 1;
      if (!aqui && (vacia(filas[r]) || esTitulo(filas, r, ancho))) continue;
      const { textos, datos } = encabezadosDe(filas, r, ancho);
      const ahora = encabezadosParaComparar(textos);
      // Sin texto en el encabezado no hay con qué comprobar que siga siendo la misma columna.
      const igual = (c: number) => !!ahora[c] && ahora[c] === guardados[c];
      const cambiadas = {
        clave: cols.every(igual) ? [] : cols,
        ...Object.fromEntries(
          CAMPOS_SIMPLES.map((c) => {
            const i = acomodo[c];
            return [c, i === null || igual(i) ? [] : [i]];
          }),
        ),
      } as Record<keyof Acomodo, number[]>;
      const dudas = Object.fromEntries(
        Object.entries(cambiadas).filter(([, x]) => x.length),
      ) as Dudas;
      const cambio = Object.keys(dudas).length > 0;
      if (cambio && !aqui) continue;
      if (cambio) {
        const sinDudosas = Object.fromEntries(
          Object.entries(acomodo).map(([c, v]) => [c, c in dudas ? null : v]),
        ) as unknown as Acomodo;
        mismoLugar = lecturaDe(hoja, r, datos, { acomodo: sinDudosas, dudas });
        continue;
      }
      // Primero donde sí hay claves; luego la misma hoja, una a la vista, la misma fila y la que más trae.
      const claves = clavesEnDatos(filas, datos, acomodo);
      const p =
        (claves ? 800 : 0) + (propia ? 400 : 0) + (h.oculta ? 0 : 200) + (aqui ? 100 : 0) + claves;
      if (!mejor || p > mejor.p) mejor = { l: { hoja, encabezado: r, datos, acomodo }, p };
    }
  });
  const igual = (mejor as { l: Lectura } | null)?.l;
  return igual ?? (proponerLectura(libro) ? null : mismoLugar);
}

/** Los renglones como los recibe la base (app.cotejo_excel_material). */
export function renglonesParaEnviar(renglones: readonly RenglonExcel[]) {
  return renglones.map((r) => ({
    fila: r.fila,
    clave_excel: r.claveExcel,
    clave: r.clave,
    descripcion: r.descripcion,
    grupo: r.grupo,
    region: r.region,
    precio: r.precio,
    cantidad_maxima: r.cantidadMaxima,
    marca: r.marca,
    fabricante: r.fabricante,
    registro_sanitario: r.registro,
  }));
}

export type RenglonParaEnviar = ReturnType<typeof renglonesParaEnviar>[number];

/** Lo que llegó del navegador (sin confiar en su forma) → renglones para la base, o null. */
export function renglonesValidos(v: unknown): RenglonParaEnviar[] | null {
  if (!Array.isArray(v) || v.length === 0 || v.length > RENGLONES_MAX) return null;
  const filas = new Set<number>();
  const salida: RenglonParaEnviar[] = [];
  const cadena = (x: unknown, max: number, nulo: boolean): string | null | undefined => {
    if (x === null || x === undefined) return nulo ? null : undefined;
    return typeof x === "string" && x.length <= max ? x : undefined;
  };
  const numero = (x: unknown): number | null | undefined =>
    x === null || x === undefined
      ? null
      : typeof x === "number" && Number.isFinite(x) && x >= 0 && x < 1e12
        ? x
        : undefined;
  for (const x of v) {
    if (!x || typeof x !== "object") return null;
    const o = x as Record<string, unknown>;
    const fila = o.fila;
    if (typeof fila !== "number" || !Number.isInteger(fila) || fila < 1 || fila > 1_000_000)
      return null;
    if (filas.has(fila)) return null;
    filas.add(fila);
    const r = {
      fila,
      clave_excel: cadena(o.clave_excel, 60, false),
      clave: cadena(o.clave, 12, true),
      descripcion: cadena(o.descripcion, DESCRIPCION_MAX, false),
      grupo: cadena(o.grupo, GRUPO_MAX, false),
      region: cadena(o.region, 120, true),
      precio: numero(o.precio),
      cantidad_maxima: numero(o.cantidad_maxima),
      marca: cadena(o.marca, 120, true),
      fabricante: cadena(o.fabricante, 120, true),
      registro_sanitario: cadena(o.registro_sanitario, 60, true),
    };
    if (Object.values(r).some((y) => y === undefined)) return null;
    if (r.clave !== null && !/^\d{3}\.\d{3}\.\d{4}$/.test(r.clave as string)) return null;
    if (!(r.grupo as string).trim()) return null;
    if (r.cantidad_maxima !== null && !Number.isInteger(r.cantidad_maxima)) return null;
    salida.push(r as RenglonParaEnviar);
  }
  return salida;
}

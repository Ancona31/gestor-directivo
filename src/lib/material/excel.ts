/**
 * Lector tolerante del Excel del contrato (docs/especificacion/material-de-osteosintesis.md §4.1 y
 * §4.2; etapa 4). Lógica pura: recibe el libro ya leído en el navegador (hojas como tablas de
 * celdas, sin el archivo) y propone hoja, fila de encabezados y qué columna es qué; luego arma los
 * renglones que la jefatura confirma. Aguanta varias hojas (ocultas, de instrumental o de
 * presupuesto), títulos y celdas combinadas antes de la tabla, la partida en una sola celda
 * combinada, la clave partida en tres columnas (grupo, genérico, específico) que a veces pierde
 * los ceros de la izquierda, descripciones muy largas y la fila de totales al final. Sin red y sin
 * IA: reglas fijas sobre los encabezados.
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
  | { tipo: "una"; col: number }
  | { tipo: "tres"; cols: [number, number, number] };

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

/** Cómo se lee: hoja, fila de encabezados y primera fila de datos (desde 0), y el acomodo. */
export interface Lectura {
  hoja: number;
  encabezado: number;
  datos: number;
  acomodo: Acomodo;
}

export interface RenglonExcel {
  /** Fila del Excel (desde 1), para decir «Renglón 14». */
  fila: number;
  /** La clave tal como venía («60 · 725 · 1543»). */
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
  /** Renglones de título o en blanco que se saltaron dentro de la tabla. */
  apartados: number;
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
}

export const RENGLONES_MAX = 1000;
export const DESCRIPCION_MAX = 2000;
const FILAS_A_REVISAR = 40;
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
const esSubencabezado = (f: Celda[] | undefined) =>
  !!f &&
  f.some((v) => {
    const h = normalizarEncabezado(textoCelda(v));
    return h.includes("generico") || h.includes("especifico");
  });

/** Texto de encabezado por columna: la fila y, si la de abajo es «grupo · genérico · específico», también esa. */
export function encabezadosDe(
  filas: Celda[][],
  fila: number,
): { textos: string[]; datos: number } {
  const ancho = anchoDe(filas);
  const conSub = !esSubencabezado(filas[fila]) && esSubencabezado(filas[fila + 1]);
  const textos: string[] = [];
  for (let c = 0; c < ancho; c++) {
    const a = textoCelda(filas[fila]?.[c]);
    const b = conSub ? textoCelda(filas[fila + 1]?.[c]) : "";
    textos.push(a && b && a !== b ? `${a} ${b}` : a || b);
  }
  return { textos, datos: fila + (conSub ? 2 : 1) };
}

/** Qué columna es qué, por las palabras del encabezado. */
export function reconocerColumnas(textos: readonly string[]): Acomodo {
  const h = textos.map(normalizarEncabezado);
  const usadas = new Set<number>();
  const primera = (pred: (t: string, i: number) => boolean) => {
    const i = h.findIndex((t, j) => !usadas.has(j) && t !== "" && pred(t, j));
    return i < 0 ? null : i;
  };

  let clave: ClaveColumnas | null = null;
  const ge = primera((t) => tiene(t, "generico"));
  const es = primera((t) => tiene(t, "especifico"));
  if (ge !== null && es !== null) {
    const gr = ge > 0 && tiene(h[ge - 1], "grupo", "gpo", "clave") ? ge - 1 : null;
    if (gr !== null) {
      clave = { tipo: "tres", cols: [gr, ge, es] };
      usadas.add(gr).add(ge).add(es);
    }
  }
  if (!clave) {
    const k = primera((t) => /\bclave\b/.test(t) || /\bcve\b/.test(t));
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
      primera((t) => tiene(t, "descripcion")),
  );
  const grupo = tomar(
    primera((t) => tiene(t, "sistema")) ??
      primera((t) => /\bgrupo\b/.test(t)) ??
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

const canonica = (g: string, ge: string, e: string) =>
  `${g.padStart(3, "0")}.${ge.padStart(3, "0")}.${e.padStart(4, "0")}`;

/** La clave de un renglón: canónica si se pudo, y como venía. */
export function claveDeRenglon(
  fila: readonly Celda[],
  cols: ClaveColumnas,
): { clave: string | null; claveExcel: string } {
  if (cols.tipo === "tres") {
    const partes = cols.cols.map((c) => textoCelda(fila[c]));
    const d = cols.cols.map((c) => digitos(fila[c]));
    const claveExcel = partes.some((p) => p) ? partes.filter((p) => p).join(" · ") : "";
    const ok = d[0] && d[1] && d[2] && d[0].length <= 3 && d[1].length <= 3 && d[2].length <= 4;
    return { clave: ok ? canonica(d[0], d[1], d[2]) : null, claveExcel };
  }
  const v = fila[cols.col];
  const claveExcel = textoCelda(v);
  if (!claveExcel) return { clave: null, claveExcel };
  const t = typeof v === "number" ? String(Math.round(v)) : claveExcel;
  const m = /^(\d{1,3})\s*[.\-_/ ]\s*(\d{1,3})\s*[.\-_/ ]\s*(\d{1,4})$/.exec(t);
  if (m) return { clave: canonica(m[1], m[2], m[3]), claveExcel };
  if (/^\d+$/.test(t) && (t.length === 10 || t.length === 9)) {
    const d = t.padStart(10, "0");
    return { clave: canonica(d.slice(0, 3), d.slice(3, 6), d.slice(6)), claveExcel };
  }
  return { clave: null, claveExcel };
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
const ES_TOTAL = /^(gran )?(sub)?total(es)?\b|^importe total\b|^suma\b|^total general\b/;

function clavesEnDatos(filas: Celda[][], datos: number, a: Acomodo): number {
  if (!a.clave) return 0;
  let n = 0;
  for (let r = datos; r < Math.min(filas.length, datos + 30); r++) {
    if (filas[r] && claveDeRenglon(filas[r], a.clave).clave) n++;
  }
  return n;
}

/** Hoja, fila de encabezados y acomodo más probables. null si ninguna hoja parece la tabla. */
export function proponerLectura(libro: LibroLeido): Lectura | null {
  let mejor: { l: Lectura; p: number; k: number } | null = null;
  const orden = libro.hojas
    .map((h, i) => ({ h, i }))
    .sort((a, b) => Number(a.h.oculta) - Number(b.h.oculta));
  for (const { h, i } of orden) {
    if (mejor && h.oculta && mejor.p >= 5) break;
    const filas = rellenarCombinadas(h);
    for (let r = 0; r < Math.min(filas.length, FILAS_A_REVISAR); r++) {
      if (vacia(filas[r])) continue;
      const { textos, datos } = encabezadosDe(filas, r);
      const acomodo = reconocerColumnas(textos);
      const p = puntaje(acomodo);
      if (p < 5 || !acomodo.clave) continue;
      const k = clavesEnDatos(filas, datos, acomodo);
      if (!mejor || p * 100 + k > mejor.p * 100 + mejor.k)
        mejor = { l: { hoja: i, encabezado: r, datos, acomodo }, p, k };
    }
  }
  return mejor?.l ?? null;
}

/** Lectura con la hoja y fila dadas (la jefatura las cambió): reconoce las columnas de nuevo. */
export function lecturaEn(libro: LibroLeido, hoja: number, encabezado: number): Lectura {
  const filas = rellenarCombinadas(libro.hojas[hoja]);
  const { textos, datos } = encabezadosDe(filas, encabezado);
  return { hoja, encabezado, datos, acomodo: reconocerColumnas(textos) };
}

/** Los encabezados de la lectura, para los selectores («E · CLAVE GRUPO»). */
export function columnasDe(libro: LibroLeido, l: Lectura): { indice: number; texto: string }[] {
  const filas = rellenarCombinadas(libro.hojas[l.hoja]);
  const { textos } = encabezadosDe(filas, l.encabezado);
  const ancho = Math.max(textos.length, anchoDe(filas.slice(l.datos, l.datos + 30)));
  return Array.from({ length: ancho }, (_, i) => ({ indice: i, texto: textos[i] ?? "" }));
}

/** Lo que falta para poder cotejar (clave y descripción); null si se puede. */
export function faltaParaLeer(a: Acomodo): string | null {
  if (!a.clave) return "la clave";
  if (a.descripcion === null) return "la descripción";
  return null;
}

/** Los renglones de la tabla con el acomodo confirmado. */
export function leerRenglones(libro: LibroLeido, l: Lectura): ResultadoLectura {
  const hoja = libro.hojas[l.hoja];
  const filas = rellenarCombinadas(hoja);
  const a = l.acomodo;
  const renglones: RenglonExcel[] = [];
  let filaTotales: number | null = null;
  let apartados = 0;
  let grupoActual = "";
  let regionActual = "";
  let titulo = "";
  if (!a.clave) return { renglones, filaTotales, apartados, grupos: 0 };
  for (let r = l.datos; r < filas.length; r++) {
    const f = filas[r] ?? [];
    if (vacia(f)) continue;
    const { clave, claveExcel } = claveDeRenglon(f, a.clave);
    const descripcion = a.descripcion !== null ? textoCelda(f[a.descripcion]) : "";
    const precio = a.precio !== null ? precioDeCelda(f[a.precio]) : null;
    if (!clave) {
      const textos = f.map((v) => normalizarEncabezado(textoCelda(v))).filter((t) => t);
      if (textos.some((t) => ES_TOTAL.test(t))) {
        if (renglones.length) {
          filaTotales = r + 1;
          break;
        }
        apartados++;
        continue;
      }
      // Un título dentro de la tabla («MIEMBRO TORÁCICO»): sin clave, sin precio.
      if (!claveExcel || (precio === null && !/\d/.test(claveExcel))) {
        const distintos = new Set(f.map((v) => textoCelda(v)).filter((t) => t));
        if (distintos.size === 1) titulo = [...distintos][0];
        apartados++;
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
  return {
    renglones,
    filaTotales,
    apartados,
    grupos: new Set(renglones.map((x) => normalizarEncabezado(x.grupo))).size,
  };
}

// ── Recordar el acomodo por proveedor ────────────────────────────────────────────────────────────
const letraONulo = (i: number | null) => (i === null ? null : letraDeColumna(i));

export function acomodoParaGuardar(libro: LibroLeido, l: Lectura): AcomodoGuardado {
  const a = l.acomodo;
  return {
    hoja: libro.hojas[l.hoja]?.nombre ?? "",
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
  };
}

/**
 * El acomodo que se usó la vez pasada con esta empresa, si este libro tiene esa hoja y en esa fila
 * hay encabezados en las columnas de la clave y la descripción. Si no, null (se propone de nuevo).
 */
export function lecturaGuardada(libro: LibroLeido, g: AcomodoGuardado): Lectura | null {
  const hoja = libro.hojas.findIndex((h) => h.nombre === g.hoja);
  if (hoja < 0 || !g.clave || !g.descripcion) return null;
  const encabezado = g.fila - 1;
  const filas = rellenarCombinadas(libro.hojas[hoja]);
  if (encabezado < 0 || encabezado >= filas.length) return null;
  const { textos, datos } = encabezadosDe(filas, encabezado);
  const col = (x: string | null) => (x === null ? null : columnaDeLetra(x));
  const cols = g.clave.map((x) => columnaDeLetra(x) as number);
  const descripcion = col(g.descripcion);
  if (descripcion === null || !textos[descripcion] || cols.some((c) => !textos[c])) return null;
  const acomodo: Acomodo = {
    clave:
      cols.length === 1
        ? { tipo: "una", col: cols[0] }
        : { tipo: "tres", cols: [cols[0], cols[1], cols[2]] },
    descripcion,
    grupo: col(g.grupo),
    region: col(g.region),
    precio: col(g.precio),
    cantidadMaxima: col(g.cantidadMaxima),
    marca: col(g.marca),
    fabricante: col(g.fabricante),
    registro: col(g.registro),
  };
  return { hoja, encabezado, datos, acomodo };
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

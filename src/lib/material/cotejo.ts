/**
 * El cotejo del Excel contra el catálogo nacional, del lado de la pantalla (etapa 4; migraciones
 * 1276–1278; docs/especificacion/material-de-osteosintesis.md §4.3 y §4.4). La base decide el
 * tipo de cada diferencia (app.cotejo_excel_material); aquí se leen sus filas, se cuentan las
 * cajas, se sabe qué decisión vale para cada tipo y se resalta lo que no coincide con la MISMA
 * regla de fichas de la base (app.fichas_material). Lógica pura: sin red, sin React.
 */
import type { Choque, DatoCambiado } from "@/lib/dominio/guardado";
import { formatoPesos, plural } from "./contratos";
import type { ChoqueEscrito } from "./pedido";
import { terminacionEscrita } from "./terminaciones";

export type TipoCotejo = "cuadra" | "otra" | "noesta" | "precio" | "grupo" | "clave" | "repetida";
export type TipoDecision = "homologar" | "otra_clave" | "excepcion" | "fuera" | "pasar" | "dejar";

export interface Decision {
  decision: TipoDecision;
  clave?: string;
  nota?: string;
}

/** La clave con la terminación que trae el Excel. */
export const claveDelCotejo = (e: Pick<ElementoCotejo, "clave" | "claveExcel">): string =>
  e.clave ? e.clave + terminacionEscrita(e.claveExcel) : e.claveExcel;

export interface ElementoCotejo {
  id: string;
  tipo: TipoCotejo;
  fila: number;
  grupo: string;
  region: string | null;
  claveExcel: string;
  clave: string | null;
  descripcion: string;
  precio: number | null;
  catalogo: { clave: string; nombreCorto: string; descripcion: string } | null;
  parecido: number | null;
  sugerencia: {
    clave: string;
    nombreCorto: string;
    descripcion: string;
    digito: boolean;
    /** Otra clave corresponde igual o casi igual: no hay una segura. */
    empate: boolean;
    precio: number | null;
    empresa: string | null;
  } | null;
  /** Precio de antes ({precio, anio, empresa}) o, en una repetida, el del renglón que se queda. */
  referencia: {
    precio: number | null;
    anio: number | null;
    empresa: string | null;
    fila: number | null;
  } | null;
  dueno: {
    empresa: string;
    numero: string;
    anio: number;
    desdeCambio: string;
    grupo: string | null;
    /** De una clave: las terminaciones que hoy trae y las que trae este Excel (vacía: la clave sola). */
    terminaciones?: string[];
    trae?: string[];
  } | null;
  filas: number | null;
  decision: Decision | null;
  claveFinal: string | null;
  pendiente: boolean;
  fuera: boolean;
}

export interface DecisionResuelta {
  tipo: Exclude<TipoCotejo, "cuadra">;
  fila: number | null;
  clave: string | null;
  grupo: string | null;
  descripcionContrato: string | null;
  descripcionCatalogo: string | null;
  precioContrato: number | null;
  precioReferencia: number | null;
  referencia: string | null;
  decision: TipoDecision;
  claveCorregida: string | null;
  nombreCorregida: string | null;
  nota: string | null;
  quien: string;
  cuando: string;
}

export interface CargaExcel {
  id: string;
  contratoId: string;
  estado: "aplicada" | "deshecha";
  version: number;
  archivo: string;
  creadoEn: string;
  quien: string;
  claves: number;
  grupos: number;
  fuera: number;
  discrepancias: number;
  /** false: ya estaba todo igual; no hay qué deshacer. */
  cambio: boolean;
  decisiones: DecisionResuelta[];
}

export interface SistemaDeCarga {
  id: string;
  nombre: string;
  origen: string;
  sinContrato: number;
}

export interface ResumenCarga {
  id: string;
  contratoId: string;
  estado: "aplicada" | "deshecha";
  version: number;
  archivo: string;
  claves: number;
  grupos: number;
  fuera: number;
  discrepancias: number;
  /** false: ya estaba todo igual; no hay qué deshacer. */
  cambio: boolean;
  sistemas: SistemaDeCarga[];
}

// ── Textos (los de la maqueta) ───────────────────────────────────────────────────────────────────
export const TIPOS_COTEJO: readonly TipoCotejo[] = [
  "cuadra",
  "otra",
  "noesta",
  "precio",
  "grupo",
  "clave",
  "repetida",
];
export const TIPOS_DIFERENCIA = TIPOS_COTEJO.filter((t) => t !== "cuadra");

export const ETIQUETA_TIPO: Record<TipoCotejo, string> = {
  cuadra: "Cuadran",
  otra: "La descripción no coincide",
  noesta: "La clave no está en el catálogo",
  precio: "Precio fuera de lo esperado",
  grupo: "Grupo que ya trae otro proveedor",
  clave: "Clave que ya trae otro proveedor",
  repetida: "Clave repetida con otro precio",
};

export const ETIQUETA_DECISION: Record<TipoDecision, string> = {
  homologar: "Homologada con el catálogo",
  otra_clave: "Es otra clave",
  excepcion: "Excepción",
  fuera: "Se deja fuera",
  pasar: "Pasa a este proveedor",
  dejar: "Se queda donde está",
};

/**
 * Qué se puede decidir en cada tipo (las mismas reglas de app.cotejar_excel_material). Una clave que
 * no está en el catálogo no entra como excepción: no existe la pieza «sin clave».
 */
export const DECISIONES_DE: Record<Exclude<TipoCotejo, "cuadra">, readonly TipoDecision[]> = {
  otra: ["homologar", "otra_clave", "excepcion", "fuera"],
  noesta: ["otra_clave", "fuera"],
  precio: ["excepcion", "fuera"],
  repetida: ["fuera"],
  grupo: ["pasar", "dejar"],
  clave: ["pasar", "dejar"],
};

export const NOTA_EXCEPCION_MAX = 200;

// ── Lectura de filas ─────────────────────────────────────────────────────────────────────────────
const texto = (v: unknown): string => (typeof v === "string" ? v : "");
const textoONulo = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const numeroONulo = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v)
    ? v
    : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))
      ? Number(v)
      : null;
const objeto = (v: unknown): Record<string, unknown> | null =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
const esTipo = (v: unknown): v is TipoCotejo => TIPOS_COTEJO.includes(v as TipoCotejo);
const DECISIONES: readonly TipoDecision[] = [
  "homologar",
  "otra_clave",
  "excepcion",
  "fuera",
  "pasar",
  "dejar",
];
const esDecision = (v: unknown): v is TipoDecision => DECISIONES.includes(v as TipoDecision);

function decisionDe(v: unknown): Decision | null {
  const o = objeto(v);
  if (!o || !esDecision(o.decision)) return null;
  const d: Decision = { decision: o.decision };
  if (typeof o.clave === "string") d.clave = o.clave;
  if (typeof o.nota === "string") d.nota = o.nota;
  return d;
}

/** Qué terminaciones deja de traer el otro proveedor si se pasa la clave: van todas juntas. Vacío si no lleva ninguna. */
export function terminacionesDelDueno(d: NonNullable<ElementoCotejo["dueno"]>): string {
  const suyas = d.terminaciones ?? [];
  const trae = d.trae ?? [];
  if (![...suyas, ...trae].some(Boolean)) return "";
  const lista = (l: string[]) =>
    l
      .map((t) => t || "la clave sin terminación")
      .join(", ")
      .replace(/, ([^,]*)$/, " y $1");
  const pierde = suyas.filter((t) => !trae.includes(t));
  return (
    `${d.empresa} trae ${lista(suyas)}; este Excel, ${lista(trae)}. ` +
    "Todas las terminaciones de una clave van con un solo proveedor: si la pasas, " +
    `${d.empresa} deja de traerla${pierde.length ? ` y nadie traerá ${lista(pierde)}` : ""}. `
  );
}

export function elementoDe(f: Record<string, unknown>): ElementoCotejo {
  const cat = objeto(f.catalogo);
  const sug = objeto(f.sugerencia);
  const ref = objeto(f.referencia);
  const due = objeto(f.dueno);
  return {
    id: texto(f.id),
    tipo: esTipo(f.tipo) ? f.tipo : "cuadra",
    fila: numeroONulo(f.fila) ?? 0,
    grupo: texto(f.grupo),
    region: textoONulo(f.region),
    claveExcel: texto(f.clave_excel),
    clave: textoONulo(f.clave),
    descripcion: texto(f.descripcion),
    precio: numeroONulo(f.precio),
    catalogo: cat
      ? {
          clave: texto(cat.clave),
          nombreCorto: texto(cat.nombre_corto) || texto(cat.clave),
          descripcion: texto(cat.descripcion),
        }
      : null,
    parecido: numeroONulo(f.parecido),
    sugerencia: sug
      ? {
          clave: texto(sug.clave),
          nombreCorto: texto(sug.nombre_corto) || texto(sug.clave),
          descripcion: texto(sug.descripcion),
          digito: sug.digito === true,
          empate: sug.empate === true,
          precio: numeroONulo(sug.precio),
          empresa: textoONulo(sug.empresa),
        }
      : null,
    referencia: ref
      ? {
          precio: numeroONulo(ref.precio),
          anio: numeroONulo(ref.anio),
          empresa: textoONulo(ref.empresa),
          fila: numeroONulo(ref.fila),
        }
      : null,
    dueno: due
      ? {
          empresa: texto(due.empresa),
          numero: texto(due.numero),
          anio: numeroONulo(due.anio) ?? 0,
          desdeCambio: texto(due.desde_cambio),
          grupo: textoONulo(due.grupo),
          ...(Array.isArray(due.terminaciones)
            ? { terminaciones: due.terminaciones.map(texto) }
            : {}),
          ...(Array.isArray(due.trae) ? { trae: due.trae.map(texto) } : {}),
        }
      : null,
    filas: numeroONulo(f.filas),
    decision: decisionDe(f.decision),
    claveFinal: textoONulo(f.clave_final),
    pendiente: f.pendiente === true,
    fuera: f.fuera === true,
  };
}

function decisionResueltaDe(x: Record<string, unknown>): DecisionResuelta | null {
  if (!esTipo(x.tipo) || x.tipo === "cuadra" || !esDecision(x.decision)) return null;
  return {
    tipo: x.tipo,
    fila: numeroONulo(x.fila),
    clave: textoONulo(x.clave),
    grupo: textoONulo(x.grupo),
    descripcionContrato: textoONulo(x.descripcion_contrato),
    descripcionCatalogo: textoONulo(x.descripcion_catalogo),
    precioContrato: numeroONulo(x.precio_contrato),
    precioReferencia: numeroONulo(x.precio_referencia),
    referencia: textoONulo(x.referencia),
    decision: x.decision,
    claveCorregida: textoONulo(x.clave_corregida),
    nombreCorregida: textoONulo(x.nombre_corregida),
    nota: textoONulo(x.nota),
    quien: texto(x.quien),
    cuando: texto(x.cuando),
  };
}

export function cargaDe(f: Record<string, unknown>): CargaExcel {
  return {
    id: texto(f.id),
    contratoId: texto(f.contrato_id),
    estado: f.estado === "deshecha" ? "deshecha" : "aplicada",
    version: numeroONulo(f.version) ?? 0,
    archivo: texto(f.archivo),
    creadoEn: texto(f.creado_en),
    quien: texto(f.quien),
    claves: numeroONulo(f.claves) ?? 0,
    grupos: numeroONulo(f.grupos) ?? 0,
    fuera: numeroONulo(f.fuera) ?? 0,
    discrepancias: numeroONulo(f.discrepancias) ?? 0,
    cambio: f.cambio !== false,
    decisiones: (Array.isArray(f.decisiones) ? f.decisiones : [])
      .map((x) => objeto(x))
      .filter((x): x is Record<string, unknown> => x !== null)
      .map(decisionResueltaDe)
      .filter((x): x is DecisionResuelta => x !== null),
  };
}

export function resumenCargaDe(f: Record<string, unknown>): ResumenCarga {
  return {
    id: texto(f.id),
    contratoId: texto(f.contrato_id),
    estado: f.estado === "deshecha" ? "deshecha" : "aplicada",
    version: numeroONulo(f.version) ?? 0,
    archivo: texto(f.archivo),
    claves: numeroONulo(f.claves) ?? 0,
    grupos: numeroONulo(f.grupos) ?? 0,
    fuera: numeroONulo(f.fuera) ?? 0,
    discrepancias: numeroONulo(f.discrepancias) ?? 0,
    cambio: f.cambio !== false,
    sistemas: (Array.isArray(f.sistemas) ? f.sistemas : [])
      .map((x) => objeto(x))
      .filter((x): x is Record<string, unknown> => x !== null)
      .map((s) => ({
        id: texto(s.id),
        nombre: texto(s.nombre),
        origen: texto(s.origen),
        sinContrato: numeroONulo(s.sin_contrato) ?? 0,
      })),
  };
}

// ── Cajas y decisiones ───────────────────────────────────────────────────────────────────────────
export interface ConteoTipo {
  tipo: TipoCotejo;
  total: number;
  faltan: number;
}

/** Las cajas con su conteo: «Cuadran» siempre; las diferencias, solo si hay. */
export function conteos(elementos: readonly ElementoCotejo[]): ConteoTipo[] {
  return TIPOS_COTEJO.map((tipo) => {
    const de = elementos.filter((e) => e.tipo === tipo);
    return { tipo, total: de.length, faltan: de.filter((e) => e.pendiente).length };
  }).filter((c) => c.tipo === "cuadra" || c.total > 0);
}

export const pendientes = (elementos: readonly ElementoCotejo[]) =>
  elementos.filter((e) => e.pendiente).length;

/** La primera caja con algo por decidir (desde la actual); si no, la actual o «Cuadran». */
export function cajaSiguiente(
  elementos: readonly ElementoCotejo[],
  actual: TipoCotejo | null,
): TipoCotejo {
  const con = (t: TipoCotejo) => elementos.some((e) => e.tipo === t && e.pendiente);
  if (actual && con(actual)) return actual;
  const i = actual ? (TIPOS_DIFERENCIA as readonly TipoCotejo[]).indexOf(actual) : -1;
  const orden = [...TIPOS_DIFERENCIA.slice(i + 1), ...TIPOS_DIFERENCIA.slice(0, i + 1)];
  return (
    orden.find(con) ??
    (actual && elementos.some((e) => e.tipo === actual) ? actual : null) ??
    TIPOS_DIFERENCIA.find((t) => elementos.some((e) => e.tipo === t)) ??
    "cuadra"
  );
}

/** ¿Vale esta decisión para este tipo? (otra clave con 10 dígitos; excepción con nota). */
export function decisionValida(tipo: TipoCotejo, d: Decision): boolean {
  if (tipo === "cuadra" || !DECISIONES_DE[tipo].includes(d.decision)) return false;
  if (d.decision === "otra_clave") return /^\d{3}\.\d{3}\.\d{4}$/.test(d.clave ?? "");
  if (d.decision === "excepcion") {
    const n = (d.nota ?? "").replace(/\s+/g, " ").trim();
    return n.length >= 1 && n.length <= NOTA_EXCEPCION_MAX;
  }
  return true;
}

/** Las claves que no están en el catálogo y faltan por decidir: se pueden dejar fuera juntas. */
export const sinCatalogoPorDecidir = (elementos: readonly ElementoCotejo[]) =>
  elementos.filter((e) => e.tipo === "noesta" && e.pendiente).sort((a, b) => a.fila - b.fila);

export function dejarFueraJuntas(
  decisiones: Readonly<Record<string, Decision>>,
  ids: readonly string[],
): Record<string, Decision> {
  return {
    ...decisiones,
    ...Object.fromEntries(ids.map((id) => [id, { decision: "fuera" as const }])),
  };
}

/** «Deshacer»: esas vuelven a quedar por decidir; las que ya se decidieron de otra forma, no. */
export function regresarJuntas(
  decisiones: Readonly<Record<string, Decision>>,
  ids: readonly string[],
): Record<string, Decision> {
  return Object.fromEntries(
    Object.entries(decisiones).filter(([id, d]) => !ids.includes(id) || d.decision !== "fuera"),
  );
}

/** Solo las decisiones válidas de elementos que existen, como las espera la base. */
export function decisionesParaEnviar(
  decisiones: Readonly<Record<string, Decision>>,
  elementos: readonly ElementoCotejo[],
): Record<string, Decision> {
  const tipos = new Map(elementos.map((e) => [e.id, e.tipo]));
  const salida: Record<string, Decision> = {};
  for (const [id, d] of Object.entries(decisiones)) {
    const t = tipos.get(id);
    if (t && decisionValida(t, d)) salida[id] = d;
  }
  return salida;
}

// ── Comparar textos (misma regla que app.fichas_material) ────────────────────────────────────────
const VACIAS_BASE =
  "de la el los las y o a en con para por del al que sin un una se su sus mm incluye medidas intermedias entre especificadas ademas comprende dimensiones equivalentes sistemas lo requieran";

export function fichaDePalabra(w: string): string {
  if (/^\d+\.\d+$/.test(w)) return w.replace(/0+$/, "").replace(/\.$/, "");
  if (w.length > 4 && w.endsWith("es") && !/\d/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !/\d/.test(w)) return w.slice(0, -1);
  return w;
}
const VACIAS = new Set(VACIAS_BASE.split(" ").map(fichaDePalabra));

const sinAcentos = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "");
const recortar = (w: string) => w.replace(/^[./]+|[./]+$/g, "");

/** Las fichas de un texto (palabras y medidas que cuentan para comparar). */
export function fichas(t: string): Set<string> {
  const base = sinAcentos(t.replace(/°/g, " grados ").toLowerCase())
    .replace(/(\d),(\d)/g, "$1.$2")
    // El número pegado a su unidad se separa: «3.5mm», «x40».
    .replace(/(\d)(?=[a-z])|([a-z])(?=\d)/g, "$& ");
  const salida = new Set<string>();
  for (const w of base.split(/[^a-z0-9./]+/)) {
    const f = fichaDePalabra(recortar(w));
    if (f && !VACIAS.has(f)) salida.add(f);
  }
  return salida;
}

export interface Trozo {
  texto: string;
  /** Esta palabra no está en el otro texto. */
  marca: boolean;
}

/** El texto en trozos, marcando las palabras que el otro texto no trae. */
export function resaltar(t: string, otro: string): Trozo[] {
  const del = fichas(otro);
  const trozos: Trozo[] = [];
  for (const parte of t.split(/(\s+)/)) {
    if (!parte) continue;
    const suyas = [...fichas(parte.replace(/°/g, ""))];
    trozos.push({ texto: parte, marca: suyas.some((f) => !del.has(f)) });
  }
  // Un espacio entre dos palabras marcadas va dentro de la marca; luego se juntan los iguales.
  trozos.forEach((x, i) => {
    if (/^\s+$/.test(x.texto) && trozos[i - 1]?.marca && trozos[i + 1]?.marca) x.marca = true;
  });
  return trozos.reduce<Trozo[]>((juntos, x) => {
    const ultimo = juntos[juntos.length - 1];
    if (ultimo && ultimo.marca === x.marca) ultimo.texto += x.texto;
    else juntos.push({ ...x });
    return juntos;
  }, []);
}

/** Corta un texto largo en una palabra completa. */
export function corta(t: string, n = 170): string {
  if (t.length <= n) return t;
  const c = t.slice(0, n);
  const e = c.lastIndexOf(" ");
  return `${(e > n * 0.6 ? c.slice(0, e) : c).replace(/[\s,.;:]+$/, "")}…`;
}

/** «8 veces más caro», «3.5 veces más barato». */
export function vecesPrecio(precio: number | null, antes: number | null): string | null {
  if (precio === null || antes === null || antes <= 0) return null;
  if (precio === 0) return "Sin costo; antes sí se pagaba";
  const r = precio / antes;
  const n = (x: number) => (Math.round(x * 10) / 10).toLocaleString("es-MX");
  return r >= 1 ? `${n(r)} veces más caro` : `${n(1 / r)} veces más barato`;
}

/** El nombre corto de la tarjeta: el del catálogo o las primeras palabras de la descripción. */
export function tituloDe(e: ElementoCotejo): string {
  if (e.catalogo) return e.catalogo.nombreCorto;
  const d = e.descripcion.split(/[,.;]/)[0]?.trim();
  return d ? corta(d, 60) : e.claveExcel || "Sin descripción";
}

/** Las decisiones que llegaron del navegador (sin confiar en su forma), o null. */
export function decisionesValidas(v: unknown): Record<string, Decision> | null {
  const o = objeto(v);
  if (!o) return null;
  const entradas = Object.entries(o);
  if (entradas.length > 3000) return null;
  const salida: Record<string, Decision> = {};
  for (const [id, x] of entradas) {
    if (!/^(r\d{1,7}|d\d{1,7}|k:\d{3}\.\d{3}\.\d{4}|g:[a-z0-9 ]{1,120})$/.test(id)) return null;
    const d = decisionDe(x);
    if (!d) return null;
    if (d.clave !== undefined && !/^\d{3}\.\d{3}\.\d{4}$/.test(d.clave)) return null;
    if (d.nota !== undefined && d.nota.length > NOTA_EXCEPCION_MAX * 2) return null;
    salida[id] = d;
  }
  return salida;
}

// ── Alguien puso un precio después del cotejo (1387) ─────────────────────────────────────────────
/** clave → su precio en el contrato al cotejar. */
export type PreciosVistos = Record<string, number | null>;
/** Cuántos precios se escriben uno por uno. */
const PRECIOS_A_LA_VISTA = 6;

export function choqueDePrecios(
  elementos: readonly ElementoCotejo[],
  choque: Choque,
): ChoqueEscrito {
  const datos = choque.tipo === "egresado" ? [] : choque.datos;
  const del = (clave: string) => {
    const suyos = elementos.filter(
      (e) => (e.claveFinal ?? e.clave) === clave.slice(0, 12) && !e.fuera && e.tipo !== "repetida",
    );
    return suyos.find((e) => terminacionEscrita(e.claveExcel) === clave.slice(12)) ?? suyos[0];
  };
  const linea = (clave: string, precio: unknown) =>
    `${[del(clave)?.catalogo?.nombreCorto ?? clave.slice(0, 12), clave.slice(12)].filter(Boolean).join(" ")}: ${typeof precio === "number" ? formatoPesos(precio) : "sin precio"}`;
  const lista = (l: string[]) =>
    [
      ...l.slice(0, PRECIOS_A_LA_VISTA),
      ...(l.length > PRECIOS_A_LA_VISTA
        ? [`y ${plural(l.length - PRECIOS_A_LA_VISTA, "precio más", "precios más")}`]
        : []),
    ].join("\n");
  const juntos = new Map<string, DatoCambiado[]>();
  for (const d of datos)
    juntos.set(d.por?.nombre ?? "", [...(juntos.get(d.por?.nombre ?? "") ?? []), d]);
  return {
    titulo: "Cambiaron un precio",
    choque:
      choque.tipo === "egresado"
        ? choque
        : {
            ...choque,
            datos: [...juntos].map(([dato, ds]) => ({
              ...ds.reduce((a, b) => ((b.en ?? "") > (a.en ?? "") ? b : a)),
              dato,
              ahora: lista(ds.map((d) => linea(d.dato, d.ahora))),
            })),
          },
    tuyo: lista(datos.map((d) => linea(d.dato, del(d.dato)?.precio))),
    textoDejar: "No aplicar todavía",
    textoPoner: "Poner los del Excel",
    junto: null,
  };
}

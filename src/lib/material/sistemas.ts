/**
 * Lógica pura de los sistemas de osteosíntesis y los juegos completos (migraciones 1030–1032):
 * la forma de lo que devuelven app.sistemas_material, app.sistema_material, app.juegos_material y
 * app.regiones_sistemas_material; el borrador que edita la jefatura (interruptores, principal,
 * complemento, agregar pieza o juego) y lo que se manda a guardar; prefijos CIE-9; regiones. La base
 * vuelve a validar todo; aquí se avisa antes con las mismas reglas.
 *
 * Un sistema NO lleva cantidades, medidas ni proveedor: eso lo escribe quien pide («¿Cuántas vas a
 * ocupar?» y el complemento de medidas). Ángel: «la plantilla no tiene por qué mandar sobre el
 * médico».
 */
import { comparable, limpiarTexto } from "./claves";

export const NOMBRE_SISTEMA_MIN = 2;
export const NOMBRE_SISTEMA_MAX = 40;
export const NOMBRE_JUEGO_MAX = 60;
export const REGION_MAX = 40;
export const PARA_MAX = 120;
export const RENGLONES_MAX = 80;
export const CLAVES_JUEGO_MAX = 60;
export const PREFIJOS_CIE9_MAX = 20;

export type OrigenSistema = "sugerido" | "propio";

/** Una fila de la lista (app.sistemas_material). */
export interface FilaSistema {
  id: string;
  nombre: string;
  region: string;
  para: string | null;
  origen: OrigenSistema;
  porRevisar: boolean;
  activo: boolean;
  piezas: number;
  juegos: number;
  cie9Prefijos: string[];
  version: number;
}

export interface ClaveDeJuego {
  clave: string;
  nombreCorto: string;
  tipoClave: string | null;
}

export interface RenglonPieza {
  tipo: "pieza";
  clave: string;
  nombreCorto: string;
  /** Tipo de la clave en el catálogo nacional: de ahí salen las sugerencias de llenado. */
  tipoClave: string | null;
  principal: boolean;
  complemento: boolean;
  nota: string | null;
  excluida: boolean;
}

export interface RenglonJuego {
  tipo: "juego";
  juegoId: string;
  nombre: string;
  claves: ClaveDeJuego[];
  principal: boolean;
  complemento: boolean;
  nota: string | null;
}

export type RenglonSistema = RenglonPieza | RenglonJuego;

/** Un sistema con sus renglones activos (app.sistema_material). */
export interface DetalleSistema {
  id: string;
  nombre: string;
  region: string;
  para: string | null;
  origen: OrigenSistema;
  porRevisar: boolean;
  activo: boolean;
  cie9Prefijos: string[];
  version: number;
  renglones: RenglonSistema[];
}

export interface JuegoMaterial {
  id: string;
  nombre: string;
  activo: boolean;
  version: number;
  claves: ClaveDeJuego[];
  /** Cuántos sistemas activos lo llevan. */
  sistemas: number;
}

export interface RegionConConteo {
  region: string;
  sistemas: number;
}

// ── Lectura de filas ─────────────────────────────────────────────────────────────────────────────
const texto = (v: unknown): string => (typeof v === "string" ? v : "");
const textoONulo = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const numero = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const lista = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
const objetos = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v)
    ? v.filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null)
    : [];
const origen = (v: unknown): OrigenSistema => (v === "propio" ? "propio" : "sugerido");

export function filaSistemaDe(f: Record<string, unknown>): FilaSistema {
  return {
    id: texto(f.id),
    nombre: texto(f.nombre),
    region: texto(f.region),
    para: textoONulo(f.para),
    origen: origen(f.origen),
    porRevisar: f.por_revisar === true,
    activo: f.activo !== false,
    piezas: numero(f.piezas),
    juegos: numero(f.juegos),
    cie9Prefijos: lista(f.cie9_prefijos),
    version: numero(f.version),
  };
}

export function clavesDeJuegoDe(v: unknown): ClaveDeJuego[] {
  return objetos(v)
    .map((c) => ({
      clave: texto(c.clave),
      nombreCorto: texto(c.nombre_corto),
      tipoClave: textoONulo(c.tipo_clave),
    }))
    .filter((c) => c.clave !== "");
}

export function renglonesDe(v: unknown): RenglonSistema[] {
  const salida: RenglonSistema[] = [];
  for (const r of objetos(v)) {
    const comun = {
      principal: r.principal === true,
      complemento: r.complemento === true,
      nota: textoONulo(r.nota),
    };
    if (r.tipo === "pieza" && texto(r.clave))
      salida.push({
        tipo: "pieza",
        clave: texto(r.clave),
        nombreCorto: texto(r.nombre_corto) || texto(r.clave),
        tipoClave: textoONulo(r.tipo_clave),
        excluida: r.excluida === true,
        ...comun,
      });
    else if (r.tipo === "juego" && texto(r.juego_id))
      salida.push({
        tipo: "juego",
        juegoId: texto(r.juego_id),
        nombre: texto(r.nombre),
        claves: clavesDeJuegoDe(r.claves),
        ...comun,
      });
  }
  return salida;
}

export function detalleSistemaDe(f: Record<string, unknown>): DetalleSistema {
  const fila = filaSistemaDe(f);
  return {
    id: fila.id,
    nombre: fila.nombre,
    region: fila.region,
    para: fila.para,
    origen: fila.origen,
    porRevisar: fila.porRevisar,
    activo: fila.activo,
    cie9Prefijos: fila.cie9Prefijos,
    version: fila.version,
    renglones: renglonesDe(f.renglones),
  };
}

export function juegoDe(f: Record<string, unknown>): JuegoMaterial {
  return {
    id: texto(f.id),
    nombre: texto(f.nombre),
    activo: f.activo !== false,
    version: numero(f.version),
    claves: clavesDeJuegoDe(f.claves),
    sistemas: numero(f.sistemas),
  };
}

export function regionesDe(filas: readonly Record<string, unknown>[]): RegionConConteo[] {
  return ordenarRegiones(
    filas
      .map((f) => ({ region: texto(f.region), sistemas: numero(f.sistemas) }))
      .filter((r) => r.region !== ""),
  );
}

// ── Regiones ─────────────────────────────────────────────────────────────────────────────────────
/** Orden anatómico de las regiones de fábrica (de arriba abajo; luego columna y prótesis). */
export const ORDEN_REGIONES = [
  "clavícula y escápula",
  "húmero proximal",
  "húmero diáfisis",
  "húmero distal",
  "codo y olécranon",
  "antebrazo",
  "radio distal",
  "mano",
  "pelvis y acetábulo",
  "cadera y fémur proximal",
  "fémur diáfisis",
  "fémur distal",
  "rótula",
  "tibia proximal",
  "tibia diáfisis",
  "tibia distal y tobillo",
  "pie",
  "columna cervical",
  "columna toracolumbar",
  "prótesis de hombro y codo",
  "prótesis de cadera",
  "prótesis de rodilla",
  "tumoral",
  "artroscopia",
  "general",
];

function lugarDeRegion(region: string): number {
  const i = ORDEN_REGIONES.findIndex((r) => comparable(r) === comparable(region));
  return i < 0 ? ORDEN_REGIONES.length : i;
}

export function ordenarRegiones<T extends { region: string }>(filas: readonly T[]): T[] {
  return [...filas].sort(
    (a, b) =>
      lugarDeRegion(a.region) - lugarDeRegion(b.region) ||
      comparable(a.region).localeCompare(comparable(b.region), "es"),
  );
}

/** «clavícula y escápula» → «Clavícula y escápula». */
export function nombreDeRegion(region: string): string {
  const r = limpiarTexto(region);
  return r ? r[0].toLocaleUpperCase("es-MX") + r.slice(1) : r;
}

/** Los sistemas por región, en orden anatómico y por nombre dentro de cada una. */
export function agruparPorRegion(
  filas: readonly FilaSistema[],
): { region: string; sistemas: FilaSistema[] }[] {
  const grupos = new Map<string, FilaSistema[]>();
  for (const f of filas) {
    const g = grupos.get(f.region) ?? [];
    g.push(f);
    grupos.set(f.region, g);
  }
  return ordenarRegiones([...grupos].map(([region, sistemas]) => ({ region, sistemas }))).map(
    (g) => ({
      ...g,
      sistemas: [...g.sistemas].sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
    }),
  );
}

/** «3 piezas · 1 juego». */
export function resumenRenglones(piezas: number, juegos: number): string {
  const p = `${piezas} ${piezas === 1 ? "pieza" : "piezas"}`;
  if (!juegos) return p;
  return `${p} · ${juegos} ${juegos === 1 ? "juego" : "juegos"}`;
}

// ── Nombres ──────────────────────────────────────────────────────────────────────────────────────
/** Como la base (app.nombre_material_comparable): sin acentos, mayúsculas ni signos. */
export function nombreComparable(t: string): string {
  return comparable(t.replace(/(\d)\s*[.,]\s*(\d)/g, "$1p$2"))
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** ¿Otro sistema (o juego) ya usa ese nombre? Devuelve el nombre que choca. */
export function nombreOcupado(
  nombre: string,
  existentes: readonly { id: string; nombre: string }[],
  propioId: string | null,
): string | null {
  const c = nombreComparable(nombre);
  if (!c) return null;
  return (
    existentes.find((e) => e.id !== propioId && nombreComparable(e.nombre) === c)?.nombre ?? null
  );
}

// ── Prefijos CIE-9 ───────────────────────────────────────────────────────────────────────────────
export const PREFIJO_CIE9 = /^\d{2}(\.\d{1,2})?$/;

/** Un prefijo tal como se teclea («79. 3», «79,3») → «79.3», o el error en llano. */
export function normalizarPrefijoCie9(
  t: string,
): { ok: true; valor: string } | { ok: false; error: string } {
  const v = t.replace(/\s+/g, "").replace(",", ".");
  if (!PREFIJO_CIE9.test(v))
    return {
      ok: false,
      error: "Van dos dígitos y, si acaso, un punto y uno o dos más: 79, 79.3 o 79.35.",
    };
  return { ok: true, valor: v };
}

export function agregarPrefijoCie9(
  lista: readonly string[],
  t: string,
): { ok: true; lista: string[] } | { ok: false; error: string } {
  const r = normalizarPrefijoCie9(t);
  if (!r.ok) return r;
  if (lista.includes(r.valor)) return { ok: false, error: `${r.valor} ya está en la lista.` };
  if (lista.length >= PREFIJOS_CIE9_MAX)
    return { ok: false, error: `Caben hasta ${PREFIJOS_CIE9_MAX} prefijos.` };
  return { ok: true, lista: [...lista, r.valor] };
}

export function prefijosCie9Validos(v: unknown): v is string[] {
  return (
    Array.isArray(v) &&
    v.length <= PREFIJOS_CIE9_MAX &&
    v.every((x) => typeof x === "string" && PREFIJO_CIE9.test(x)) &&
    new Set(v).size === v.length
  );
}

// ── Borrador del editor ──────────────────────────────────────────────────────────────────────────
/** Un renglón en el editor: encendido (va en el sistema) o apagado (se quita al guardar). */
export type RenglonBorrador = RenglonSistema & {
  encendido: boolean;
  /** Agregado en esta edición (se puede quitar del todo antes de guardar). */
  agregado?: boolean;
};

export interface BorradorSistema {
  /** null = sistema nuevo. */
  id: string | null;
  version: number;
  nombre: string;
  region: string;
  para: string;
  cie9: string[];
  renglones: RenglonBorrador[];
}

export const llaveRenglon = (r: RenglonSistema): string =>
  r.tipo === "pieza" ? `p:${r.clave}` : `j:${r.juegoId}`;

export function nombreDeRenglon(r: RenglonSistema): string {
  return r.tipo === "pieza" ? r.nombreCorto : r.nombre;
}

export function borradorDe(d: DetalleSistema): BorradorSistema {
  return {
    id: d.id,
    version: d.version,
    nombre: d.nombre,
    region: d.region,
    para: d.para ?? "",
    cie9: [...d.cie9Prefijos],
    renglones: d.renglones.map((r) => ({ ...r, encendido: true })),
  };
}

/** Pieza del catálogo para agregar (lo que da la búsqueda de claves). */
export interface PiezaDelCatalogo {
  clave: string;
  nombreCorto: string;
  tipoClave?: string | null;
}

export function piezaComoRenglon(p: PiezaDelCatalogo, principal = false): RenglonPieza {
  return {
    tipo: "pieza",
    clave: p.clave,
    nombreCorto: p.nombreCorto,
    tipoClave: p.tipoClave ?? null,
    principal,
    complemento: false,
    nota: null,
    excluida: false,
  };
}

export function juegoComoRenglon(j: JuegoMaterial): RenglonJuego {
  return {
    tipo: "juego",
    juegoId: j.id,
    nombre: j.nombre,
    claves: j.claves,
    principal: false,
    complemento: false,
    nota: null,
  };
}

/** Sistema nuevo desde las piezas tocadas en el catálogo: la primera queda como principal. */
export function borradorNuevo(piezas: readonly PiezaDelCatalogo[]): BorradorSistema {
  return {
    id: null,
    version: 0,
    nombre: "",
    region: "",
    para: "",
    cie9: [],
    renglones: piezas.map((p, i) => ({ ...piezaComoRenglon(p, i === 0), encendido: true })),
  };
}

const conRenglon = (
  b: BorradorSistema,
  i: number,
  f: (r: RenglonBorrador) => RenglonBorrador,
): BorradorSistema => ({ ...b, renglones: b.renglones.map((r, j) => (j === i ? f(r) : r)) });

export function alternarRenglon(b: BorradorSistema, i: number): BorradorSistema {
  return conRenglon(b, i, (r) => ({ ...r, encendido: !r.encendido }));
}

/** Principal sí o no (un principal no es complemento). */
export function alternarPrincipal(b: BorradorSistema, i: number): BorradorSistema {
  return conRenglon(b, i, (r) => ({
    ...r,
    principal: !r.principal,
    complemento: r.principal ? r.complemento : false,
  }));
}

/** Complemento opcional sí o no (un complemento no es principal). */
export function alternarComplemento(b: BorradorSistema, i: number): BorradorSistema {
  return conRenglon(b, i, (r) => ({
    ...r,
    complemento: !r.complemento,
    principal: r.complemento ? r.principal : false,
  }));
}

/** Agrega un renglón; si ya estaba (apagado o no), lo enciende en su lugar. */
export function agregarRenglon(b: BorradorSistema, r: RenglonSistema): BorradorSistema {
  const llave = llaveRenglon(r);
  const i = b.renglones.findIndex((x) => llaveRenglon(x) === llave);
  if (i >= 0) return conRenglon(b, i, (x) => ({ ...x, encendido: true }));
  return { ...b, renglones: [...b.renglones, { ...r, encendido: true, agregado: true }] };
}

/** Quita del todo un renglón agregado en esta edición. */
export function quitarAgregado(b: BorradorSistema, i: number): BorradorSistema {
  return { ...b, renglones: b.renglones.filter((r, j) => j !== i || !r.agregado) };
}

export function encendidos(b: BorradorSistema): RenglonBorrador[] {
  return b.renglones.filter((r) => r.encendido);
}

/** Lo que recibe app.fn_guardar_sistema_material en p_renglones: los encendidos, en su orden. */
export function renglonesParaGuardar(b: BorradorSistema): Record<string, unknown>[] {
  return encendidos(b).map((r) =>
    r.tipo === "pieza"
      ? {
          tipo: "pieza",
          clave: r.clave,
          principal: r.principal,
          complemento: r.complemento,
          nota: r.nota,
        }
      : {
          tipo: "juego",
          juego_id: r.juegoId,
          principal: r.principal,
          complemento: r.complemento,
          nota: r.nota,
        },
  );
}

/** Firma del estado que importa al guardar (para saber si hay cambios). */
export function firmaBorrador(b: BorradorSistema): string {
  return JSON.stringify({
    n: limpiarTexto(b.nombre),
    r: limpiarTexto(b.region),
    p: limpiarTexto(b.para),
    c: b.cie9,
    x: renglonesParaGuardar(b),
  });
}

export interface ErroresBorrador {
  nombre?: string;
  region?: string;
  para?: string;
  renglones?: string;
}

/** Lo que impide guardar, en llano (vacío = se puede). */
export function erroresDeBorrador(
  b: BorradorSistema,
  existentes: readonly { id: string; nombre: string }[] = [],
): ErroresBorrador {
  const e: ErroresBorrador = {};
  const nombre = limpiarTexto(b.nombre);
  if (nombre.length < NOMBRE_SISTEMA_MIN || nombre.length > NOMBRE_SISTEMA_MAX)
    e.nombre = `El nombre corto lleva de ${NOMBRE_SISTEMA_MIN} a ${NOMBRE_SISTEMA_MAX} letras.`;
  else {
    const choca = nombreOcupado(nombre, existentes, b.id);
    if (choca) e.nombre = `Ya hay un sistema que se llama «${choca}». Ponle otro.`;
  }
  const region = limpiarTexto(b.region);
  if (region.length < 2 || region.length > REGION_MAX) e.region = "Elige la región.";
  if (limpiarTexto(b.para).length > PARA_MAX) e.para = `Hasta ${PARA_MAX} letras.`;
  const on = encendidos(b);
  if (!on.length) e.renglones = "Prende al menos una pieza o un juego.";
  else if (on.length > RENGLONES_MAX) e.renglones = `Caben hasta ${RENGLONES_MAX} renglones.`;
  else if (!on.some((r) => r.principal))
    e.renglones = "Marca al menos una pieza como principal (el implante que define el sistema).";
  return e;
}

export const sinErrores = (e: ErroresBorrador) => Object.keys(e).length === 0;

/** La forma del cambio que llega a la acción de servidor (se revisa otra vez allá). */
export function renglonesValidos(v: unknown): v is Record<string, unknown>[] {
  if (!Array.isArray(v) || v.length === 0 || v.length > RENGLONES_MAX) return false;
  return v.every(
    (r) =>
      typeof r === "object" &&
      r !== null &&
      (((r as Record<string, unknown>).tipo === "pieza" &&
        typeof (r as Record<string, unknown>).clave === "string") ||
        ((r as Record<string, unknown>).tipo === "juego" &&
          typeof (r as Record<string, unknown>).juego_id === "string")) &&
      typeof (r as Record<string, unknown>).principal === "boolean" &&
      typeof (r as Record<string, unknown>).complemento === "boolean",
  );
}

// ── Vista previa: lo que llena quien pide ────────────────────────────────────────────────────────
export interface LlenadoPieza {
  /** «¿Cuántas vas a ocupar?»: vacío (null) de inicio. */
  cuantas: number | null;
  /** Complemento de medidas: vacío de inicio. */
  complemento: string;
  /** Los complementos opcionales llegan apagados al pedido. */
  pedir: boolean;
}

export function llenadoInicial(r: RenglonSistema): LlenadoPieza {
  return { cuantas: null, complemento: "", pedir: !r.complemento };
}

/** El renglón como lo lee el proveedor («Placa DCP 3.5 · 5, 6 y 7 orificios · se usará 1»). */
export function lineaDelProveedor(r: RenglonSistema, l: LlenadoPieza): string {
  if (r.tipo === "juego") return r.nombre;
  const partes = [r.nombreCorto];
  if (l.complemento.trim()) partes.push(limpiarTexto(l.complemento));
  if (l.cuantas) partes.push(`${l.cuantas === 1 ? "se usará" : "se usarán"} ${l.cuantas}`);
  return partes.join(" · ");
}

/** Errores de la base, en llano (42501 permiso, 22023 datos, 40001 choque). */
export function mensajeDeErrorSistemas(
  error: { code?: string; message?: string },
  que: "sistema" | "juego" = "sistema",
): string {
  switch (error.code) {
    case "42501":
      return "Solo el jefe del servicio o su suplente cambian los sistemas. Si lo eres, vuelve a entrar.";
    case "40001":
      return `Alguien cambió este ${que} al mismo tiempo. Se recargó: revisa y vuelve a intentarlo.`;
    case "22023":
      return error.message ? `${error.message.replace(/\.$/, "")}.` : "Revisa los datos.";
    default:
      return "No se pudo guardar. Vuelve a intentarlo.";
  }
}

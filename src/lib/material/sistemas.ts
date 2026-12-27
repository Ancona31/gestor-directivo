/**
 * Lógica pura de los sistemas de osteosíntesis y los juegos completos (migraciones 1271–1273):
 * la forma de lo que devuelven app.sistemas_material, app.sistema_material, app.juegos_material y
 * app.regiones_sistemas_material; el borrador que edita la jefatura (interruptores, «viene puesta» u
 * opcional, medida fija, agregar pieza o juego) y lo que se manda a guardar; prefijos CIE-9;
 * regiones. La base vuelve a validar todo; aquí se avisa antes con las mismas reglas.
 *
 * Al elegir el sistema entra de golpe todo lo que «viene puesta»; lo opcional queda a un toque. Un
 * sistema NO lleva cantidades ni proveedor: eso lo dice quien pide (Ángel: «la plantilla no tiene
 * por qué mandar sobre el médico»). La medida solo se fija cuando define la pieza («2.0 mm» del
 * clavo Kirschner), y la misma clave puede ir varias veces con distinta medida.
 */
import { codigoDeSqlstate } from "@/lib/datos/errores";
import { congelar, type Choque, type Visto } from "@/lib/dominio/guardado";
import { comparable, limpiarTexto } from "./claves";
import { medidaConUnidad } from "./rangos";
import { conLoDeAhora, conLoVistoAntes } from "./tras-rechazo";

export const NOMBRE_SISTEMA_MIN = 2;
export const NOMBRE_SISTEMA_MAX = 40;
export const NOMBRE_JUEGO_MAX = 60;
export const REGION_MAX = 40;
export const MEDIDA_MAX = 20;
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
  /** Descripción del catálogo (solo en los grupos del contrato). */
  descripcion?: string;
}

export interface RenglonPieza {
  tipo: "pieza";
  clave: string;
  nombreCorto: string;
  /** Tipo de la clave en el catálogo nacional: de ahí salen las sugerencias de llenado. */
  tipoClave: string | null;
  /** Medida fija («2.0 mm»), solo cuando define la pieza; null: la pone quien pide. */
  medida: string | null;
  /** false: viene puesta (entra de golpe al elegir el sistema). */
  opcional: boolean;
  /** Descripción del catálogo nacional: de ahí sale el rango de medidas (`rangos.ts`). */
  descripcion: string;
  nota: string | null;
  excluida: boolean;
}

export interface RenglonJuego {
  tipo: "juego";
  juegoId: string;
  nombre: string;
  claves: ClaveDeJuego[];
  opcional: boolean;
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
      ...(texto(c.descripcion) ? { descripcion: texto(c.descripcion) } : {}),
    }))
    .filter((c) => c.clave !== "");
}

export function renglonesDe(v: unknown): RenglonSistema[] {
  const salida: RenglonSistema[] = [];
  for (const r of objetos(v)) {
    const comun = {
      opcional: r.opcional === true,
      nota: textoONulo(r.nota),
    };
    if (r.tipo === "pieza" && texto(r.clave))
      salida.push({
        tipo: "pieza",
        clave: texto(r.clave),
        nombreCorto: texto(r.nombre_corto) || texto(r.clave),
        tipoClave: textoONulo(r.tipo_clave),
        medida: textoONulo(r.medida),
        descripcion: texto(r.descripcion),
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

// ── Nombre y medida de un renglón ────────────────────────────────────────────────────────────────
/** Como la base (app.medida_material_comparable): «2.0 mm» = «2 mm» = «2,0»; sin medida = "". */
export function medidaComparable(t: string | null): string {
  return comparable(t ?? "")
    .replace(/\s+/g, "")
    .replaceAll(",", ".")
    .replace(/(\.\d*?)0+(?!\d)/g, "$1")
    .replace(/\.(?!\d)/g, "")
    .replace(/(\d)mm$/, "$1");
}

/** El rango con que terminan algunos nombres cortos: «Clavillo de Kirschner liso 1.0–2.5 mm». */
const RANGO_AL_FINAL = /\s+\d+(?:\.\d+)?\s*[–-]\s*\d+(?:\.\d+)?\s*mm$/;

/** Nombre y medida fija por separado; con medida, el nombre ya no repite el rango de la clave. */
export function partesDeRenglon(r: RenglonSistema): { nombre: string; medida: string | null } {
  if (r.tipo === "juego") return { nombre: r.nombre, medida: null };
  const medida = limpiarTexto(r.medida ?? "") || null;
  return { nombre: medida ? r.nombreCorto.replace(RANGO_AL_FINAL, "") : r.nombreCorto, medida };
}

/** «Clavillo de Kirschner liso 2.0 mm». */
export function nombreDeRenglon(r: RenglonSistema): string {
  const { nombre, medida } = partesDeRenglon(r);
  return medida ? `${nombre} ${medida}` : nombre;
}

/** Qué es un renglón: la clave CON su medida, o el juego. Dos iguales no caben en un sistema. */
export const llaveRenglon = (r: RenglonSistema): string =>
  r.tipo === "pieza" ? `p:${r.clave}|${medidaComparable(r.medida)}` : `j:${r.juegoId}`;

// ── Borrador del editor ──────────────────────────────────────────────────────────────────────────
/** Un renglón en el editor: encendido (va en el sistema) o apagado (se quita al guardar). */
export type RenglonBorrador = RenglonSistema & {
  /** Identidad en la pantalla: no cambia aunque cambie la medida. */
  uid: string;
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
  /** El sistema como estaba al empezar a editarlo; sin él, es nuevo. */
  visto?: Visto<VistoSistema>;
  /** Lo que se mandó y se rechazó sin decir qué cambió: al llegar lo de ahora se junta (sistemaTrasRechazo). */
  mandado?: BorradorSistema;
}

/** Un renglón como lo guarda la base (p_renglones de app.fn_guardar_sistema_material). */
export type RenglonDeBase =
  | { tipo: "pieza"; clave: string; medida: string | null; opcional: boolean; nota: string | null }
  | { tipo: "juego"; juego_id: string; opcional: boolean; nota: string | null };

/** Lo que se vio de un sistema y de un juego, con los nombres de la base (1382). */
export interface VistoSistema {
  nombre: string;
  region: string;
  para: string | null;
  cie9: string[];
  renglones: RenglonDeBase[];
}
export interface VistoJuego {
  nombre: string;
  claves: string[];
}
export const vistoDeSistema = (d: DetalleSistema): VistoSistema => ({
  nombre: d.nombre,
  region: d.region,
  para: d.para,
  cie9: d.cie9Prefijos,
  renglones: renglonesDeBase(d.renglones),
});
export const vistoDeJuego = (j: JuegoMaterial | null): VistoJuego => ({
  nombre: j?.nombre ?? "",
  claves: (j?.claves ?? []).map((c) => c.clave),
});

export function borradorDe(d: DetalleSistema): BorradorSistema {
  return {
    id: d.id,
    version: d.version,
    nombre: d.nombre,
    region: d.region,
    para: d.para ?? "",
    cie9: [...d.cie9Prefijos],
    renglones: conUid(d.renglones),
    visto: congelar(vistoDeSistema(d)),
  };
}

/** Renglones encendidos de un borrador, cada uno con su identidad. */
export const conUid = (renglones: readonly RenglonSistema[]): RenglonBorrador[] =>
  renglones.map((r, i) => ({ ...r, uid: `r${i}`, encendido: true }));

function uidNuevo(b: BorradorSistema): string {
  const usados = b.renglones.map((r) => /^n(\d+)$/.exec(r.uid)?.[1]).filter((x) => x);
  return `n${Math.max(0, ...usados.map(Number)) + 1}`;
}

/** Pieza del catálogo para agregar (lo que da la búsqueda de claves). */
export interface PiezaDelCatalogo {
  clave: string;
  nombreCorto: string;
  tipoClave?: string | null;
  descripcion?: string;
}

export function piezaComoRenglon(p: PiezaDelCatalogo): RenglonPieza {
  return {
    tipo: "pieza",
    clave: p.clave,
    nombreCorto: p.nombreCorto,
    tipoClave: p.tipoClave ?? null,
    medida: null,
    opcional: false,
    descripcion: p.descripcion ?? "",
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
    opcional: false,
    nota: null,
  };
}

/** «Crear sistema»: en blanco. */
export const borradorVacio = (): BorradorSistema => ({
  id: null,
  version: 0,
  nombre: "",
  region: "",
  para: "",
  cie9: [],
  renglones: [],
});

/**
 * «Duplicar y ajustar»: uno nuevo con todo lo del otro menos el nombre. Un juego desactivado ya no
 * se ofrece para sistemas nuevos, así que no pasa a la copia.
 */
export function copiaDe(b: BorradorSistema, juegos: readonly JuegoMaterial[]): BorradorSistema {
  const inactivos = new Set(juegos.filter((j) => !j.activo).map((j) => j.id));
  return {
    ...b,
    id: null,
    version: 0,
    nombre: "",
    cie9: [...b.cie9],
    renglones: conUid(
      encendidos(b).filter((r) => r.tipo === "pieza" || !inactivos.has(r.juegoId)),
    ).map((r) => ({ ...r, agregado: undefined })),
    visto: undefined,
  };
}

const conRenglon = (
  b: BorradorSistema,
  uid: string,
  f: (r: RenglonBorrador) => RenglonBorrador,
): BorradorSistema => ({ ...b, renglones: b.renglones.map((r) => (r.uid === uid ? f(r) : r)) });

export function alternarRenglon(b: BorradorSistema, uid: string): BorradorSistema {
  return conRenglon(b, uid, (r) => ({ ...r, encendido: !r.encendido }));
}

/** «Viene puesta» (entra de golpe al elegir el sistema) u «Opcional» (a un toque). */
export function ponerOpcional(b: BorradorSistema, uid: string, opcional: boolean): BorradorSistema {
  return conRenglon(b, uid, (r) => ({ ...r, opcional }));
}

/** La medida fija tal como se teclea; vacía = la pone quien pide. */
export function ponerMedida(b: BorradorSistema, uid: string, medida: string): BorradorSistema {
  return conRenglon(b, uid, (r) =>
    r.tipo === "pieza" ? { ...r, medida: medida.slice(0, MEDIDA_MAX) || null } : r,
  );
}

/** Al salir del campo: «2.0» queda «2.0 mm». */
export function cerrarMedida(b: BorradorSistema, uid: string): BorradorSistema {
  return conRenglon(b, uid, (r) =>
    r.tipo === "pieza"
      ? { ...r, medida: medidaConUnidad(r.medida ?? "", r.descripcion) || null }
      : r,
  );
}

/** La misma pieza en otra medida, justo debajo y con la medida por escribir. */
export function otraMedida(
  b: BorradorSistema,
  uid: string,
): { borrador: BorradorSistema; uid: string } {
  const i = b.renglones.findIndex((r) => r.uid === uid);
  const r = b.renglones[i];
  if (!r || r.tipo !== "pieza") return { borrador: b, uid };
  const nuevo: RenglonBorrador = {
    ...r,
    uid: uidNuevo(b),
    medida: null,
    nota: null,
    encendido: true,
    agregado: true,
  };
  return { borrador: { ...b, renglones: b.renglones.toSpliced(i + 1, 0, nuevo) }, uid: nuevo.uid };
}

/** Agrega un renglón al final; si ya estaba apagado, lo enciende en su lugar. */
export function agregarRenglon(b: BorradorSistema, r: RenglonSistema): BorradorSistema {
  const llave = llaveRenglon(r);
  const ya = b.renglones.find((x) => llaveRenglon(x) === llave);
  if (ya) return conRenglon(b, ya.uid, (x) => ({ ...x, encendido: true }));
  return {
    ...b,
    renglones: [...b.renglones, { ...r, uid: uidNuevo(b), encendido: true, agregado: true }],
  };
}

/** Quita del todo un renglón agregado en esta edición. */
export function quitarAgregado(b: BorradorSistema, uid: string): BorradorSistema {
  return { ...b, renglones: b.renglones.filter((r) => r.uid !== uid || !r.agregado) };
}

/** Saca una pieza (en todas sus medidas) o un juego: lo agregado se va; lo guardado se apaga. */
export function sacarDelSistema(
  b: BorradorSistema,
  es: (r: RenglonBorrador) => boolean,
): BorradorSistema {
  return {
    ...b,
    renglones: b.renglones
      .filter((r) => !(es(r) && r.agregado))
      .map((r) => (es(r) ? { ...r, encendido: false } : r)),
  };
}

export function encendidos(b: BorradorSistema): RenglonBorrador[] {
  return b.renglones.filter((r) => r.encendido);
}

/** El renglón encendido que repite clave Y medida (o el juego) de otro; null si no hay. */
export function renglonRepetido(b: BorradorSistema): RenglonBorrador | null {
  const vistas = new Set<string>();
  for (const r of encendidos(b)) {
    const llave = llaveRenglon(r);
    if (vistas.has(llave)) return r;
    vistas.add(llave);
  }
  return null;
}

/** «Clavillo de Kirschner liso está repetida: ponle otra medida.» */
export function avisoDeRepetido(b: BorradorSistema): string | null {
  const r = renglonRepetido(b);
  if (!r) return null;
  return r.tipo === "juego"
    ? `${r.nombre} está dos veces: quita uno.`
    : `${nombreDeRenglon(r)} está repetida: ponle otra medida.`;
}

/** Lo que recibe app.fn_guardar_sistema_material en p_renglones, en su orden. */
export function renglonesDeBase(renglones: readonly RenglonSistema[]): RenglonDeBase[] {
  return renglones.map((r) =>
    r.tipo === "pieza"
      ? {
          tipo: "pieza",
          clave: r.clave,
          medida: medidaConUnidad(r.medida ?? "", r.descripcion) || null,
          opcional: r.opcional,
          nota: r.nota,
        }
      : { tipo: "juego", juego_id: r.juegoId, opcional: r.opcional, nota: r.nota },
  );
}

/** Los encendidos, listos para guardar. */
export const renglonesParaGuardar = (b: BorradorSistema) => renglonesDeBase(encendidos(b));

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

/** ¿Se cambió algo desde que se empezó a editar? Uno nuevo siempre está por guardar. */
export function tieneCambios(b: BorradorSistema): boolean {
  const v = b.visto;
  return (
    !v ||
    firmaBorrador(b) !==
      JSON.stringify({ n: v.nombre, r: v.region, p: v.para ?? "", c: v.cie9, x: v.renglones })
  );
}

// ── Cuando otra persona cambió la misma pieza ────────────────────────────────────────────────────
const objeto = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

/** Un renglón que contestó la base; null si ya no está (o no se entiende). */
export function renglonDeBaseDe(v: unknown): RenglonDeBase | null {
  const r = objeto(v);
  if (!r) return null;
  const comun = { opcional: r.opcional === true, nota: textoONulo(r.nota) };
  if (texto(r.clave))
    return { tipo: "pieza", clave: texto(r.clave), medida: textoONulo(r.medida), ...comun };
  return texto(r.juego_id) ? { tipo: "juego", juego_id: texto(r.juego_id), ...comun } : null;
}

/** «renglon:<clave o juego>» o, si la pieza va en varias medidas, «renglon:<clave>|<medida>». */
const partesDelDato = (dato: string): { base: string; medida: string | null } | null => {
  if (!dato.startsWith("renglon:")) return null;
  const [base, medida = null] = dato.slice("renglon:".length).split("|");
  return { base, medida };
};
const esElRenglon = (
  r: { base: string; medida: string | null },
  d: { base: string; medida: string | null },
) => r.base === d.base && (d.medida === null || medidaComparable(r.medida) === d.medida);
const deBase = (r: RenglonDeBase) =>
  r.tipo === "pieza"
    ? { base: r.clave, medida: r.medida }
    : { base: r.juego_id, medida: null as string | null };
const deBorrador = (r: RenglonSistema) =>
  r.tipo === "pieza"
    ? { base: r.clave, medida: medidaConUnidad(r.medida ?? "", r.descripcion) || null }
    : { base: r.juegoId, medida: null as string | null };

/** El renglón del que habla un choque, entre los de la base. */
export function renglonDelDato(
  renglones: readonly RenglonDeBase[],
  dato: string,
): RenglonDeBase | null {
  const d = partesDelDato(dato);
  return (d && renglones.find((r) => esElRenglon(deBase(r), d))) || null;
}

/** Los mismos, en el orden que contestó la base; lo que ahí no está se queda al final. */
function enElOrdenDe<T>(
  lista: readonly T[],
  ahora: unknown,
  parte: (x: T) => { base: string; medida: string | null },
): T[] {
  const orden = (Array.isArray(ahora) ? ahora : []).flatMap((x) => {
    const r = renglonDeBaseDe(x);
    return r ? [deBase(r)] : [];
  });
  const lugar = (x: T) => {
    const p = parte(x);
    const i = orden.findIndex((o) => esElRenglon(p, { ...o, medida: medidaComparable(o.medida) }));
    return i < 0 ? orden.length : i;
  };
  return [...lista].sort((a, b) => lugar(a) - lugar(b));
}

/** Tras enseñar el choque: lo visto ya es lo que hay en esos datos. */
export function vistoTrasChoqueDeSistema(
  visto: Visto<VistoSistema>,
  choque: Choque,
): Visto<VistoSistema> {
  if (choque.tipo === "egresado") return visto;
  const v: VistoSistema = { ...visto, renglones: [...visto.renglones] };
  for (const { dato, ahora } of choque.datos) {
    const d = partesDelDato(dato);
    if (d) {
      const i = v.renglones.findIndex((r) => esElRenglon(deBase(r), d));
      const r = renglonDeBaseDe(ahora);
      if (i >= 0) v.renglones.splice(i, 1, ...(r ? [r] : []));
      else if (r) v.renglones.push(r);
    } else if (dato === "orden") v.renglones = enElOrdenDe(v.renglones, ahora, deBase);
    else if (dato === "nombre" || dato === "region") v[dato] = texto(ahora);
    else if (dato === "para") v.para = textoONulo(ahora);
    else if (dato === "cie9") v.cie9 = lista(ahora);
  }
  return congelar(v);
}

/** «Dejar lo de ahora»: esos datos toman lo que hay; lo demás que se cambió se queda. */
export function dejarEnSistema(b: BorradorSistema, choque: Choque): BorradorSistema {
  if (choque.tipo === "egresado" || !b.visto) return b;
  const s: BorradorSistema = { ...b, visto: vistoTrasChoqueDeSistema(b.visto, choque) };
  for (const { dato, ahora } of choque.datos) {
    const d = partesDelDato(dato);
    if (d) {
      const r = renglonDeBaseDe(ahora);
      const suyos = s.renglones.filter((x) => esElRenglon(deBorrador(x), d));
      const mio = suyos.find((x) => x.encendido) ?? suyos[0];
      s.renglones = r
        ? s.renglones.map((x) =>
            x.uid !== mio?.uid
              ? x
              : ({
                  ...x,
                  opcional: r.opcional,
                  nota: r.nota,
                  encendido: true,
                  ...(r.tipo === "pieza" ? { medida: r.medida } : {}),
                } as RenglonBorrador),
          )
        : s.renglones.filter((x) => x.uid !== mio?.uid);
    } else if (dato === "orden") s.renglones = enElOrdenDe(s.renglones, ahora, deBorrador);
    else if (dato === "nombre" || dato === "region" || dato === "para") s[dato] = texto(ahora);
    else if (dato === "cie9") s.cie9 = lista(ahora);
  }
  return s;
}

/**
 * Se rechazó sin decir qué cambió (protección apagada): queda lo que hay ahora, más lo que se agregó y menos lo que se quitó aquí.
 * Donde los dos tocaron el mismo dato o la misma pieza se enseña lo de ahora, salvo que se haya escrito después de mandarlo: eso
 * se queda, con lo que se vio entonces, y al guardarlo no pisa lo que no se ha visto.
 */
export function sistemaTrasRechazo(b: BorradorSistema, ahora: DetalleSistema): BorradorSistema {
  const { mandado = b, ...mio } = b;
  if (!b.visto) return mio;
  const visto = b.visto;
  const hay = vistoDeSistema(ahora);
  const textos = (x: { nombre: string; region: string; para: string | null }) => ({
    nombre: x.nombre,
    region: x.region,
    para: x.para ?? "",
  });
  const t = conLoDeAhora(textos(b), textos(visto), textos(hay), textos(mandado));

  // Cada pieza es un dato; si va en varias medidas, cada medida.
  const suyas = renglonesParaGuardar(b);
  const mandadas = renglonesParaGuardar(mandado);
  const varias = new Set(
    [visto.renglones, hay.renglones, suyas, mandadas].flatMap((l) => {
      const bases = l.map((r) => deBase(r).base);
      return bases.filter((x, i) => bases.indexOf(x) !== i);
    }),
  );
  const dato = (p: { base: string; medida: string | null }) =>
    varias.has(p.base) ? `${p.base}|${medidaComparable(p.medida)}` : p.base;
  const porDato = (l: readonly RenglonDeBase[]) => new Map(l.map((r) => [dato(deBase(r)), r]));
  const [vistas, deAhora, encendidas, enviadas] = [
    porDato(visto.renglones),
    porDato(hay.renglones),
    porDato(suyas),
    porDato(mandadas),
  ];
  const firma = (r: RenglonDeBase | undefined) => (r ? JSON.stringify(r) : "");
  /** ¿Queda como está aquí? Lo visto, entonces, sigue siendo lo de antes si lo de ahora no se ha enseñado. */
  const seQueda = (k: string): "igual" | "despues" | null => {
    const [v, a, m] = [vistas, deAhora, encendidas].map((x) => firma(x.get(k)));
    if (a === v || a === m) return "igual";
    return m !== v && m !== firma(enviadas.get(k)) ? "despues" : null;
  };
  const suyo = (k: string) => {
    const iguales = b.renglones.filter((r) => dato(deBorrador(r)) === k);
    return iguales.find((r) => r.encendido) ?? iguales[0];
  };

  const s: BorradorSistema = {
    ...mio,
    ...t.datos,
    version: ahora.version,
    cie9: [
      ...hay.cie9.filter((x) => b.cie9.includes(x) || !visto.cie9.includes(x)),
      ...b.cie9.filter((x) => !visto.cie9.includes(x) && !hay.cie9.includes(x)),
    ],
    renglones: [],
  };
  const vistos: RenglonDeBase[] = [];
  ahora.renglones.forEach((r, i) => {
    const k = dato(deBase(hay.renglones[i]));
    const m = suyo(k);
    const queda = seQueda(k);
    if (queda && m) s.renglones.push({ ...m, agregado: false });
    if (!queda)
      s.renglones.push({
        ...r,
        uid: m?.uid ?? uidNuevo({ ...b, renglones: [...b.renglones, ...s.renglones] }),
        encendido: true,
      });
    const loVisto = queda === "despues" ? vistas.get(k) : hay.renglones[i];
    if (loVisto) vistos.push(loVisto);
  });
  // Lo que ya no está ahora: lo que se agregó aquí se queda en su lugar; lo que quitó la otra persona se va.
  b.renglones.forEach((r, i) => {
    const k = dato(deBorrador(r));
    if (deAhora.has(k)) return;
    const v = vistas.get(k);
    if (v && seQueda(k) !== "despues") return;
    if (v) vistos.push(v);
    const alFinal = b.renglones.slice(i).every((x) => !deAhora.has(dato(deBorrador(x))));
    const antes = s.renglones.findIndex((x) => x.uid === b.renglones[i - 1]?.uid);
    s.renglones.splice(alFinal ? s.renglones.length : antes + 1, 0, r);
  });
  s.visto = congelar({
    ...conLoVistoAntes<VistoSistema>(hay, visto as VistoSistema, t.despues),
    renglones: vistos,
  });
  return s;
}

/** Igual, en un juego: su nombre y sus piezas. */
export function juegoTrasRechazo(
  mio: { nombre: string; claves: readonly ClaveDeJuego[] },
  visto: VistoJuego,
  ahora: JuegoMaterial,
  mandado: string = mio.nombre,
): { nombre: string; claves: ClaveDeJuego[]; visto: VistoJuego } {
  const hay = vistoDeJuego(ahora);
  const n = conLoDeAhora(
    { nombre: mio.nombre },
    { nombre: visto.nombre },
    { nombre: hay.nombre },
    { nombre: mandado },
  );
  const puesta = (c: string) => mio.claves.some((x) => x.clave === c);
  return {
    nombre: n.datos.nombre,
    claves: [
      ...ahora.claves.filter((c) => puesta(c.clave) || !visto.claves.includes(c.clave)),
      ...mio.claves.filter((c) => !visto.claves.includes(c.clave) && !hay.claves.includes(c.clave)),
    ],
    visto: conLoVistoAntes(hay, visto, n.despues),
  };
}

/** Tras el choque en un juego: el nombre y el orden de sus piezas. */
export function dejarEnJuego<T extends { clave: string }>(
  mio: { nombre: string; claves: readonly T[] },
  choque: Choque,
): { nombre: string; claves: T[] } {
  const ahora = new Map(
    choque.tipo === "egresado" ? [] : choque.datos.map((d) => [d.dato, d.ahora]),
  );
  const orden = lista(ahora.get("orden"));
  const lugar = (c: string) => (orden.includes(c) ? orden.indexOf(c) : orden.length);
  return {
    nombre: ahora.has("nombre") ? texto(ahora.get("nombre")) : mio.nombre,
    claves: [...mio.claves].sort((a, b) => (orden.length ? lugar(a.clave) - lugar(b.clave) : 0)),
  };
}
/** Lo visto de un juego tras el choque: su nombre o su orden de ahora. */
export function vistoTrasChoqueDeJuego(v: Visto<VistoJuego>, choque: Choque): Visto<VistoJuego> {
  const r = dejarEnJuego(
    { nombre: v.nombre, claves: v.claves.map((clave) => ({ clave })) },
    choque,
  );
  return congelar({ nombre: r.nombre, claves: r.claves.map((c) => c.clave) });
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
  else if (renglonRepetido(b)) e.renglones = avisoDeRepetido(b)!;
  else if (on.every((r) => r.opcional))
    e.renglones = "Al menos una pieza o un juego tiene que venir puesto.";
  return e;
}

export const sinErrores = (e: ErroresBorrador) => Object.keys(e).length === 0;

/** La forma de los renglones que llegan al caso de uso (la base los vuelve a revisar). */
export function renglonesValidos(v: unknown): v is Record<string, unknown>[] {
  if (!Array.isArray(v) || v.length === 0 || v.length > RENGLONES_MAX) return false;
  return v.every((x) => {
    if (typeof x !== "object" || x === null) return false;
    const r = x as Record<string, unknown>;
    const medida = r.medida ?? null;
    return (
      typeof r.opcional === "boolean" &&
      ((r.tipo === "pieza" &&
        typeof r.clave === "string" &&
        (medida === null || (typeof medida === "string" && medida.length <= MEDIDA_MAX))) ||
        (r.tipo === "juego" && typeof r.juego_id === "string" && medida === null))
    );
  });
}

// ── Vista previa: lo que llena quien pide ────────────────────────────────────────────────────────
export interface LlenadoPieza {
  /** «¿Cuántas vas a ocupar?»: vacío (null) de inicio. */
  cuantas: number | null;
  /** Complemento de medidas: vacío de inicio. */
  complemento: string;
}

export const LLENADO_VACIO: LlenadoPieza = { cuantas: null, complemento: "" };

/** El renglón como lo lee el proveedor («Placa DCP 3.5 · 5, 6 y 7 orificios · se usará 1»). */
export function lineaDelProveedor(r: RenglonSistema, l: LlenadoPieza): string {
  if (r.tipo === "juego") return r.nombre;
  const partes = [nombreDeRenglon(r)];
  if (l.complemento.trim()) partes.push(limpiarTexto(l.complemento));
  if (l.cuantas) partes.push(`${l.cuantas === 1 ? "se usará" : "se usarán"} ${l.cuantas}`);
  return partes.join(" · ");
}

/** Errores de la base, en llano. */
export function mensajeDeErrorSistemas(
  error: { code?: string; message?: string },
  que: "sistema" | "juego" = "sistema",
): string {
  switch (codigoDeSqlstate(error.code)) {
    case "sin_permiso":
      return "Solo el jefe del servicio o su suplente cambian los sistemas. Si lo eres, vuelve a entrar.";
    case "conflicto_version":
      return `Alguien cambió este ${que} al mismo tiempo. Se recargó: revisa y vuelve a intentarlo.`;
    case "dato_invalido":
      return error.message ? `${error.message.replace(/\.$/, "")}.` : "Revisa los datos.";
    default:
      return "No se pudo guardar. Vuelve a intentarlo.";
  }
}

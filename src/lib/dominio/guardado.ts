/**
 * La regla común de los guardados, del lado de la app (docs/propuestas/fase-1-guardados.md §3; en la base, 1308 y
 * 1309). La pantalla manda lo nuevo y lo VISTO al abrir; si otra persona ya cambió ese dato, la base no guarda y
 * contesta qué hay ahora, quién lo puso y cuándo. Aquí: congelar lo visto, la clave contra repetidos y leer el choque.
 *
 * Puro. El gancho para las pantallas es `useVisto` (src/componentes/ui) y la tarjeta, `ChoqueDeGuardado`.
 */
import { haceCuantoYa, quienCorto } from "@/lib/dominio/censo/ya-hecho";
import { paredEnZona } from "@/lib/dominio/fechas";

/** Pistas (`hint`) con que la base avisa. Las dos primeras llegan con PT409; la última, con P0001. */
export const PISTA_DATO_CAMBIO = "dato_cambio";
export const PISTA_CONFIRMAR_QUITAR = "confirmar_quitar";
export const PISTA_EGRESADO = "egresado";

declare const HECHO_AQUI: unique symbol;

/**
 * Lo que la persona vio al abrir. Solo se hace con las funciones de este archivo: así ninguna pantalla manda por error
 * lo que se refrescó solo mientras escribía. No lo fabriques con `as` (lo vigila scripts/verificar-guardados.mjs).
 */
export type Visto<T extends object> = Readonly<T> & { readonly [HECHO_AQUI]: true };

/** Una copia que ya no cambia aunque la pantalla se refresque. */
export function congelar<T extends object>(datos: T): Visto<T> {
  return Object.freeze(structuredClone(datos)) as Visto<T>;
}

export interface QuienCambio {
  nombre: string;
  tipo: string | null;
  grado: string | null;
  /** Lo cambió la misma persona, en este equipo o en otro. */
  tu: boolean;
}

export interface DatoCambiado {
  dato: string;
  ahora: unknown;
  por: QuienCambio | null;
  /** Instante ISO. */
  en: string | null;
}

export type Choque =
  | { tipo: "cambio" | "confirmar"; datos: DatoCambiado[] }
  | {
      tipo: "egresado";
      egreso: { tipo: string | null; por: QuienCambio | null; en: string | null };
    };

type Objeto = Record<string, unknown>;
const objeto = (x: unknown): Objeto | null =>
  x && typeof x === "object" && !Array.isArray(x) ? (x as Objeto) : null;
const texto = (x: unknown): string | null => (typeof x === "string" && x.trim() ? x.trim() : null);
const instante = (x: unknown): string | null =>
  typeof x === "string" && !Number.isNaN(Date.parse(x)) ? x : null;

function leerQuien(x: unknown): QuienCambio | null {
  const o = objeto(x);
  const nombre = texto(o?.nombre);
  return o && nombre
    ? { nombre, tipo: texto(o.tipo), grado: texto(o.grado), tu: o.tu === true }
    : null;
}

/** El choque que trae un error de la base; null si no es uno (o no se entiende: se trata como error común). */
export function choqueDeError(error: {
  hint?: string | null;
  details?: string | null;
}): Choque | null {
  const pista = error.hint;
  if (pista !== PISTA_DATO_CAMBIO && pista !== PISTA_CONFIRMAR_QUITAR && pista !== PISTA_EGRESADO)
    return null;
  let detalle: Objeto | null;
  try {
    detalle = objeto(JSON.parse(error.details ?? ""));
  } catch {
    return null;
  }
  if (pista === PISTA_EGRESADO) {
    const e = objeto(detalle?.egreso);
    return e
      ? {
          tipo: "egresado",
          egreso: { tipo: texto(e.tipo), por: leerQuien(e.por), en: instante(e.en) },
        }
      : null;
  }
  const datos = (Array.isArray(detalle?.datos) ? detalle.datos : []).flatMap((x) => {
    const o = objeto(x);
    const dato = texto(o?.dato);
    return o && dato
      ? [{ dato, ahora: o.ahora ?? null, por: leerQuien(o.por), en: instante(o.en) }]
      : [];
  });
  return datos.length
    ? { tipo: pista === PISTA_CONFIRMAR_QUITAR ? "confirmar" : "cambio", datos }
    : null;
}

/** {por, en} como lo manda la base. */
export function leerQuienYCuando(x: unknown): { por: QuienCambio | null; en: string | null } {
  const o = objeto(x);
  return { por: leerQuien(o?.por), en: instante(o?.en) };
}

/**
 * Quién y cuándo, si la base rechaza lo repetido sin un dato que enseñar (se retiró, se canceló: app.repetido_ya_no). Para el
 * mensaje, con `quienYCuando`. Null si no lo dice.
 */
export function quienLoCambio(error: {
  hint?: string | null;
  details?: string | null;
}): { por: QuienCambio | null; en: string } | null {
  if (error.hint !== "conflicto_version" || !error.details) return null;
  try {
    const d = objeto(JSON.parse(error.details));
    const en = instante(d?.en);
    return en ? { por: leerQuien(d?.por), en } : null;
  } catch {
    return null;
  }
}

/** «Poner lo mío»: lo visto pasa a ser lo que se le acaba de enseñar. Si alguien cambia otra vez, vuelve a chocar. */
export function vistoTrasChoque<T extends object>(visto: Visto<T>, choque: Choque): Visto<T> {
  if (choque.tipo === "egresado") return visto;
  return congelar({
    ...(visto as T),
    ...Object.fromEntries(choque.datos.map((d) => [d.dato, d.ahora])),
  });
}

/** «Guardar los dos», solo en textos: lo que hay y, en otro renglón, lo mío. Sin repetir si uno ya trae al otro. */
export function juntarTextos(ahora: string, mio: string): string {
  const a = ahora.trim();
  const b = mio.trim();
  if (!a || b.includes(a)) return b;
  if (!b || a.includes(b)) return a;
  return `${a}\n${b}`;
}

/** «R3 Luna · 10:42, hace 2 min»; con más de un día, sin la hora. Sin zona no se inventa la hora. */
export function quienYCuando(
  x: { por: QuienCambio | null; en: string | null },
  zona?: string | null,
  ahora: number = Date.now(),
): string {
  const quien = x.por ? (x.por.tu ? "Tú" : quienCorto(x.por)) : null;
  if (!x.en) return quien ?? "";
  const hace = haceCuantoYa(x.en, ahora);
  const reciente = ahora - Date.parse(x.en) < 86_400_000;
  const hora = zona && reciente ? `${paredEnZona(new Date(x.en), zona).slice(11, 16)}, ` : "";
  return [quien, `${hora}${hace}`].filter(Boolean).join(" · ");
}

/** La clave de un guardado: la misma mientras se repita lo mismo; otra si cambia lo que se manda. */
export interface ClaveDeGuardado {
  huella: string;
  clave: string;
}

export function claveDe(
  anterior: ClaveDeGuardado | null,
  envio: unknown,
  nueva: () => string,
): ClaveDeGuardado {
  const huella = JSON.stringify(envio) ?? "";
  return anterior?.huella === huella ? anterior : { huella, clave: nueva() };
}

/**
 * Las claves de lo que se guarda desde una pregunta u hoja abierta. `clave(envio)`: la misma mientras se repita lo mismo, aunque
 * se haya perdido la respuesta. `soltar(choque)`, al elegir «Poner lo mío»: desde ahí es otro guardado, aunque se mande lo mismo
 * que la primera vez (la otra persona pudo regresar el dato a lo que se vio al abrir). Volver a tocar «Poner lo mío» en esa
 * misma tarjeta sigue siendo el mismo guardado.
 */
export function clavesDeGuardado(nueva: () => string = () => crypto.randomUUID()) {
  let ultima: ClaveDeGuardado | null = null;
  let ensenado: Choque | null = null;
  return {
    clave: (envio: unknown): string => (ultima = claveDe(ultima, envio, nueva)).clave,
    soltar: (choque: Choque | null = null): void => {
      if (choque && choque === ensenado) return;
      ensenado = choque;
      ultima = null;
    },
  };
}

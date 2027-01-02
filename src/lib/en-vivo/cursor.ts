/**
 * El registro de cambios, visto desde la app (fase 3, docs/propuestas/fase-3-registro-de-cambios.md): la
 * forma de lo que contesta la base y el cursor con que se pregunta «¿qué cambió desde que leí?».
 *
 * El cursor es `sello.xmin:xmax:abiertas`: la foto de la base al leer (`pg_current_snapshot()`), o sea
 * qué guardados ya habían terminado. Con él se sabe, sin preguntar, si lo que dice un aviso ya está en
 * lo que se ve. Ante cualquier duda la respuesta es «no»: de más puede haber una lectura; de menos, nunca.
 */
export const CLASES = [
  "paciente",
  "pendiente",
  /** Un pendiente, o algo suyo, que Quirófano no enseña: una curación, un código (1569). */
  "tarea",
  "pase",
  "estudio",
  "cirugia",
  /** El paciente de una cirugía, para quien enseña los de todo el hospital. */
  "operado",
  "sala",
  "junta",
  "guardia",
  /** El turno del rol de tratantes, con el internamiento por el que se movió (1581). */
  "tratante",
  "material",
  "catalogo_material",
  "persona",
  "acceso",
  "ajuste",
  "atencion",
  "aviso",
  /** Lo asignado a quien mira: solo le llega a esa persona. */
  "asignado",
  /** Un pendiente que se repite nació, cambió o terminó, o su paciente salió o volvió. */
  "serie",
] as const;
export type Clase = (typeof CLASES)[number];

/** Algo que cambió: solo ids. Nunca nombres, textos ni valores. */
export interface Cambio {
  clase: Clase;
  /** El id que cambió (internamiento, cirugía, sala, pedido, persona…), o null: toda la clase. */
  sujeto: string | null;
  /** Su día quirúrgico «AAAA-MM-DD», si tiene. */
  dia: string | null;
}

/** Lo que contesta `app.cambios_desde`. «todo»: hay que leer completo. */
export type Desde =
  { acceso: false } | { acceso: true; cursor: string; cambios: readonly Cambio[] | "todo" };

/** Un aviso del canal. `tx` null: no se entendió, así que se pregunta. */
export interface AvisoDeCambios {
  tx: string | null;
  /** Quién lo hizo (personal), o null si fue el sistema o no se sabe. */
  por: string | null;
  cambios: readonly Cambio[] | "todo";
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const NUMERO = /^[1-9]\d{0,18}$/;
const CURSOR = /^([0-9a-f]{16})\.(\d{1,19}):(\d{1,19}):(\d{1,19}(?:,\d{1,19})*)?$/;
/** Más largo no cabe en la dirección de la pregunta: se lee completo. */
const LARGO_MAXIMO = 4_000;

const objeto = (x: unknown): Record<string, unknown> =>
  x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {};

/** Si un solo cambio no se entiende (una versión más nueva de la base), vale por todo. */
function leerCambios(x: unknown, completa: unknown): readonly Cambio[] | "todo" {
  if (completa !== false || !Array.isArray(x)) return "todo";
  const cambios: Cambio[] = [];
  for (const y of x) {
    const { clase, sujeto = null, dia = null } = objeto(y);
    if (!(CLASES as readonly unknown[]).includes(clase)) return "todo";
    if (sujeto !== null && !(typeof sujeto === "string" && UUID.test(sujeto))) return "todo";
    if (dia !== null && !(typeof dia === "string" && FECHA.test(dia))) return "todo";
    cambios.push({ clase: clase as Clase, sujeto, dia });
  }
  return cambios;
}

/** Lee la respuesta sin fiarse de su forma; null si no se entiende. */
export function leerDesde(x: unknown): Desde | null {
  const o = objeto(x);
  if (o.acceso === false) return { acceso: false };
  if (o.acceso !== true || typeof o.cursor !== "string" || !CURSOR.test(o.cursor)) return null;
  return { acceso: true, cursor: o.cursor, cambios: leerCambios(o.cambios, o.completa) };
}

/** Lee el aviso sin fiarse de su forma. */
export function leerAvisoDeCambios(x: unknown): AvisoDeCambios {
  const { tx, por, completa, cambios } = objeto(x);
  return {
    tx: typeof tx === "string" && NUMERO.test(tx) ? tx : null,
    por: typeof por === "string" && UUID.test(por) ? por : null,
    cambios: leerCambios(cambios, completa),
  };
}

interface Foto {
  sello: string;
  /** Este número y los siguientes aún no empezaban. */
  hasta: string;
  abiertas: string[];
}

function leerCursor(cursor: string | null): Foto | null {
  const m = cursor === null ? null : CURSOR.exec(cursor);
  return m ? { sello: m[1], hasta: m[3], abiertas: m[4]?.split(",") ?? [] } : null;
}

/** a < b, sin pasar por `number`: los de la base llegan a 64 bits. */
const menor = (a: string, b: string) => (a.length !== b.length ? a.length < b.length : a < b);

/** ¿Lo leído con ese cursor ya incluye ese guardado? */
export function incluye(cursor: string | null, tx: string): boolean {
  const f = leerCursor(cursor);
  return f !== null && menor(tx, f.hasta) && !f.abiertas.includes(tx);
}

/** ¿Lo leído con `nuevo` incluye todo lo que ya se sabía con `antes`? */
export function cubre(nuevo: string | null, antes: string | null): boolean {
  if (antes === null) return true;
  const n = leerCursor(nuevo);
  const a = leerCursor(antes);
  return (
    n !== null &&
    a !== null &&
    n.sello === a.sello &&
    !menor(n.hasta, a.hasta) &&
    n.abiertas.every((tx) => !menor(tx, a.hasta) || a.abiertas.includes(tx))
  );
}

/** ¿Lo leído con `a` es posterior a lo leído con `b`? Con red lenta, una respuesta vieja llega después de la nueva. */
export const esPosterior = (a: string | null, b: string | null): boolean =>
  a !== null && b !== null && cubre(a, b) && !cubre(b, a);

/** ¿Se pueden comparar? Cambia al reiniciar el registro o lo que puede ver quien mira. */
export const mismoSello = (a: string | null, b: string | null): boolean => {
  const sello = leerCursor(a)?.sello;
  return sello !== undefined && sello === leerCursor(b)?.sello;
};

/** ¿Esa huella es un cursor? Si no, el servicio sigue con la huella de antes. */
export const esCursor = (huella: string | null | undefined): boolean =>
  typeof huella === "string" && CURSOR.test(huella);

/** Lo que una lectura debe traer para no repetirla: esos guardados y todo lo de antes de ese cursor. */
export interface Hasta {
  tx: readonly string[];
  cursor: string | null;
}
export const llegaHasta = (cursor: string | null | undefined, h: Hasta): boolean =>
  esCursor(cursor) && cubre(cursor!, h.cursor) && h.tx.every((tx) => incluye(cursor!, tx));

/**
 * ¿Lo leído con esa huella ya trae lo que se pide? Con la huella de antes, solo si es la misma. Ante la
 * duda, no.
 */
export const trae = (huella: string | null | undefined, que: string | Hasta): boolean =>
  typeof que === "string" ? huella === que : llegaHasta(huella, que);

/** Las dos cosas a la vez; null si ya son tantas que conviene volver a leer. */
export function juntarHasta(a: string | Hasta | null, b: Hasta): Hasta | null {
  if (a === null || typeof a === "string") return b;
  const tx = [...new Set([...a.tx, ...b.tx])];
  if (tx.length > 50) return null;
  return { tx, cursor: b.cursor ?? a.cursor };
}

/** El cursor con que se pregunta: uno que no cabe o no se entiende pide «todo». */
export const paraPreguntar = (cursor: string | null): string | null =>
  cursor !== null && cursor.length <= LARGO_MAXIMO && CURSOR.test(cursor) ? cursor : null;

/**
 * Orden de las columnas del censo (decisión de Ángel, 1 dic): lo dicta SOLO el jefe, es uno para
 * todo el servicio y el mismo en la tabla de la pantalla y en el censo impreso. La cama va fija
 * al inicio, siempre, y no forma parte del orden. Mostrar u ocultar columnas sigue siendo de cada
 * usuario en su pantalla.
 *
 * Espejo de `app.columnas_censo_fabrica()` (0206_orden_columnas_censo.sql): mismas claves, mismo
 * orden de fábrica. El orden vigente llega en `config.orden_columnas` (app.config_censo) y lo
 * cambia el jefe con `app.fn_ordenar_columnas_censo`.
 */
import type { ColumnaCenso } from "@/lib/pdf/plantillas/censo-datos";

/** Columnas que se ordenan (todas menos la cama), en su orden de fábrica. */
export const COLUMNAS_ORDENABLES = [
  "nss",
  "agregado",
  "nombre",
  "edad",
  "numero",
  "ingreso",
  "dias",
  "diagnostico",
  "medico",
  "estado",
  "hb",
  "labs",
  "pendientes",
  "valoraciones",
] as const;

export type ColumnaOrdenable = (typeof COLUMNAS_ORDENABLES)[number];

/** Nombre de cada columna en el panel «Columnas» (el mismo del encabezado, sin abreviar). */
export const NOMBRE_COLUMNA: Record<ColumnaOrdenable, string> = {
  nss: "NSS",
  agregado: "Agregado",
  nombre: "Nombre",
  edad: "Edad y género",
  numero: "Número (#)",
  ingreso: "Ingreso",
  dias: "Días de estancia",
  diagnostico: "Diagnóstico",
  medico: "Médico tratante",
  estado: "Estado",
  hb: "Hemoglobina",
  labs: "Laboratorios",
  pendientes: "Pendientes",
  valoraciones: "VPO · VPA",
};

const CONOCIDAS = new Set<string>(COLUMNAS_ORDENABLES);

export function esOrdenable(clave: string): clave is ColumnaOrdenable {
  return CONOCIDAS.has(clave);
}

/**
 * El orden desde lo que devuelva la base (o cualquier cosa): claves conocidas sin repetir, en su
 * orden, y al final las que falten (p. ej. una columna nueva) en orden de fábrica. Nunca falla.
 */
export function normalizarOrden(entrada: unknown): ColumnaOrdenable[] {
  const salida: ColumnaOrdenable[] = [];
  if (Array.isArray(entrada)) {
    for (const x of entrada) {
      if (typeof x === "string" && esOrdenable(x) && !salida.includes(x)) salida.push(x);
    }
  }
  for (const c of COLUMNAS_ORDENABLES) if (!salida.includes(c)) salida.push(c);
  return salida;
}

export function esOrdenDeFabrica(orden: readonly string[]): boolean {
  return (
    orden.length === COLUMNAS_ORDENABLES.length &&
    orden.every((c, i) => c === COLUMNAS_ORDENABLES[i])
  );
}

export function mismoOrden(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((c, i) => c === b[i]);
}

/** Mueve `clave` a la posición `destino` (índice en el orden completo). */
export function moverA<T extends string>(orden: readonly T[], clave: T, destino: number): T[] {
  const sin = orden.filter((c) => c !== clave);
  if (sin.length === orden.length) return [...orden];
  const i = Math.max(0, Math.min(sin.length, destino));
  return [...sin.slice(0, i), clave, ...sin.slice(i)];
}

/** Mueve `clave` un lugar a la izquierda (-1) o a la derecha (+1), dentro del orden completo. */
export function moverUnLugar<T extends string>(orden: readonly T[], clave: T, paso: -1 | 1): T[] {
  const i = orden.indexOf(clave);
  if (i < 0) return [...orden];
  return moverA(orden, clave, i + paso);
}

/**
 * Mueve `clave` a la posición `destino` entre las columnas VISIBLES (lo que se ve al arrastrar en
 * la tabla, con columnas ocultas de por medio) y devuelve el orden completo: la movida queda junto
 * a su nueva vecina visible; las ocultas no se mueven entre sí.
 */
export function moverEntreVisibles<T extends string>(
  orden: readonly T[],
  visibles: readonly T[],
  clave: T,
  destino: number,
): T[] {
  const nuevas = moverA(visibles, clave, destino);
  const j = nuevas.indexOf(clave);
  if (j < 0) return [...orden];
  const sin = orden.filter((c) => c !== clave);
  // Hacia la izquierda queda justo antes de la vecina de su derecha; hacia la derecha, justo
  // después de la de su izquierda (como se ve al soltar).
  const aLaIzquierda = j < visibles.indexOf(clave);
  const derecha = nuevas[j + 1];
  const izquierda = nuevas[j - 1];
  const k =
    (aLaIzquierda || izquierda === undefined) && derecha !== undefined
      ? sin.indexOf(derecha)
      : izquierda !== undefined
        ? sin.indexOf(izquierda) + 1
        : -1;
  if (k < 0) return [...orden];
  return [...sin.slice(0, k), clave, ...sin.slice(k)];
}

/** Ordena una lista de columnas (cualquier forma con `clave`) según el orden del servicio. */
export function ordenarSegun<C extends { clave: string }>(
  columnas: readonly C[],
  orden: readonly string[],
): C[] {
  const pos = new Map(orden.map((c, i) => [c, i]));
  const fuera = columnas.length + orden.length;
  return columnas
    .map((c, i) => ({ c, i }))
    .sort((a, b) => (pos.get(a.c.clave) ?? fuera + a.i) - (pos.get(b.c.clave) ?? fuera + b.i))
    .map((x) => x.c);
}

/** Columnas del impreso que corresponden a cada columna de la pantalla. */
const COLUMNAS_IMPRESAS: Record<ColumnaOrdenable, readonly ColumnaCenso[]> = {
  nss: ["nss"],
  agregado: ["agregado"],
  nombre: ["nombre"],
  edad: ["edad", "genero"],
  numero: ["numero"],
  ingreso: ["ingreso"],
  dias: ["diasEstancia"],
  diagnostico: ["diagnostico"],
  medico: ["medico"],
  estado: ["estado"],
  // En papel Hb y el resto van juntos en la celda de laboratorios.
  hb: ["laboratorios"],
  labs: ["laboratorios"],
  pendientes: ["pendientes"],
  valoraciones: ["valoraciones"],
};

/**
 * Columnas del censo impreso en el orden del jefe: siempre todas las del servicio (no las que
 * cada quien oculta en su pantalla), con la cama primero.
 */
export function columnasDelImpreso(orden: readonly string[]): ColumnaCenso[] {
  const salida: ColumnaCenso[] = ["cama"];
  for (const c of normalizarOrden(orden)) {
    for (const impresa of COLUMNAS_IMPRESAS[c]) if (!salida.includes(impresa)) salida.push(impresa);
  }
  return salida;
}

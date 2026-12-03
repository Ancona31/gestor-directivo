/**
 * Orden de las columnas del censo (decisión de Ángel, 1 dic): lo dicta SOLO el jefe, es uno para
 * todo el servicio y el mismo en la tabla de la pantalla y en el censo impreso. La cama va fija
 * al inicio, siempre, y no forma parte del orden. Mostrar u ocultar columnas sigue siendo de cada
 * usuario en su pantalla.
 *
 * Espejo de `app.columnas_censo_fabrica()` (0206, orden de fábrica de 0350): mismas claves, mismo
 * orden de fábrica. El orden vigente llega en `config.orden_columnas` (app.config_censo) y lo
 * cambia el jefe con `app.fn_ordenar_columnas_censo`.
 *
 * Qué columnas lleva el servicio también lo dicta el jefe (0218): `config.columnas_apagadas`, de
 * fábrica solo «#». Las apagadas no salen en la pantalla de nadie ni en el impreso; las que cada
 * quien oculta en su pantalla no cambian ni el impreso ni a los demás.
 */
import type { ColumnaCenso } from "@/lib/pdf/plantillas/censo-datos";

/** Columnas que se ordenan (todas menos la cama), en su orden de fábrica. */
export const COLUMNAS_ORDENABLES = [
  // Primero lo que dice qué le falta a cada paciente (0350, entrevista del 2 dic, punto 18): a
  // 1280 px Estado y Pendientes se ven sin desplazar.
  "nombre",
  "diagnostico",
  "estado",
  "pendientes",
  "medico",
  "nss",
  "agregado",
  "edad",
  "numero",
  "ingreso",
  "dias",
  "hb",
  "labs",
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

/** Siempre prendidas (ni el jefe las apaga ni nadie las oculta): espejo de 0218. */
export const SIEMPRE_PRENDIDAS: readonly ColumnaOrdenable[] = ["nombre", "nss"];

/** Apagadas de fábrica (espejo de `app.columnas_censo_apagadas_fabrica()`): el total ya se ve en el conteo. */
export const COLUMNAS_APAGADAS_FABRICA: readonly ColumnaOrdenable[] = ["numero"];

/**
 * Las apagadas desde lo que devuelva la base: claves conocidas que se pueden apagar, sin repetir,
 * en orden de fábrica. Sin dato (no es una lista), las de fábrica. Nunca falla.
 */
export function normalizarApagadas(entrada: unknown): ColumnaOrdenable[] {
  if (!Array.isArray(entrada)) return [...COLUMNAS_APAGADAS_FABRICA];
  return COLUMNAS_ORDENABLES.filter((c) => entrada.includes(c) && !SIEMPRE_PRENDIDAS.includes(c));
}

export function sonApagadasDeFabrica(apagadas: readonly string[]): boolean {
  return mismoOrden(normalizarApagadas(apagadas), COLUMNAS_APAGADAS_FABRICA);
}

/** Prende o apaga una columna en la lista del servicio (las siempre prendidas no cambian). */
export function alternarApagada(
  apagadas: readonly ColumnaOrdenable[],
  clave: ColumnaOrdenable,
): ColumnaOrdenable[] {
  if (SIEMPRE_PRENDIDAS.includes(clave)) return [...apagadas];
  return normalizarApagadas(
    apagadas.includes(clave) ? apagadas.filter((c) => c !== clave) : [...apagadas, clave],
  );
}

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
 * Columnas del censo impreso: exactamente las del servicio, en el orden del jefe y sin las que él
 * apagó (no las que cada quien oculta en su pantalla), con la cama primero. Hb y laboratorios
 * comparten la celda «Laboratorios»: sale si cualquiera de las dos está abierta.
 *
 * `colapsadas`: las que la pantalla tiene colapsadas tampoco salen (entrevista del 2 dic, punto 19:
 * «se imprime exactamente lo que está abierto»). La cama y el nombre siempre salen: son el renglón
 * del paciente en el papel.
 */
export function columnasDelImpreso(
  orden: readonly string[],
  apagadas: readonly string[] = COLUMNAS_APAGADAS_FABRICA,
  colapsadas: readonly string[] = [],
): ColumnaCenso[] {
  const fuera = new Set<string>(normalizarApagadas(apagadas));
  for (const c of colapsadas) if (c !== "nombre") fuera.add(c);
  const salida: ColumnaCenso[] = ["cama"];
  for (const c of normalizarOrden(orden)) {
    if (fuera.has(c)) continue;
    for (const impresa of COLUMNAS_IMPRESAS[c]) if (!salida.includes(impresa)) salida.push(impresa);
  }
  return salida;
}

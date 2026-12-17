/** Lógica pura de la Tabla: orden y columnas visibles. Sin React. */

export type ValorOrdenable = string | number | boolean | Date | null | undefined;
export type Direccion = "asc" | "desc";
export interface Orden {
  clave: string;
  direccion: Direccion;
}

const colador = new Intl.Collator("es", { numeric: true, sensitivity: "base" });

function vacio(v: ValorOrdenable): v is null | undefined {
  return v === null || v === undefined || v === "" || (typeof v === "number" && Number.isNaN(v));
}

function aNumero(v: number | boolean | Date): number {
  if (v instanceof Date) return v.getTime();
  if (typeof v === "boolean") return v ? 1 : 0;
  return v;
}

/**
 * Compara dos valores en orden ascendente. Texto con reglas del español
 * ("Ñ" después de "N", acentos no importan, "Cama 2" antes que "Cama 10").
 * Los vacíos NO se comparan aquí: ordenarFilas los manda siempre al final.
 */
export function compararValores(
  a: Exclude<ValorOrdenable, null | undefined>,
  b: Exclude<ValorOrdenable, null | undefined>,
): number {
  if (typeof a === "string" || typeof b === "string") return colador.compare(String(a), String(b));
  return aNumero(a) - aNumero(b);
}

/**
 * Devuelve una copia ordenada. Estable (empates conservan el orden original)
 * y con los valores vacíos al final en ambas direcciones.
 */
export function ordenarFilas<T>(
  filas: readonly T[],
  valor: (fila: T) => ValorOrdenable,
  direccion: Direccion,
): T[] {
  const signo = direccion === "asc" ? 1 : -1;
  return filas
    .map((fila, indice) => ({ fila, indice, v: valor(fila) }))
    .sort((x, y) => {
      const xv = vacio(x.v);
      const yv = vacio(y.v);
      if (xv && yv) return x.indice - y.indice;
      if (xv) return 1;
      if (yv) return -1;
      const c = compararValores(
        x.v as Exclude<ValorOrdenable, null | undefined>,
        y.v as Exclude<ValorOrdenable, null | undefined>,
      );
      return c !== 0 ? c * signo : x.indice - y.indice;
    })
    .map((x) => x.fila);
}

/** Ciclo al tocar un encabezado: sin orden → asc → desc → sin orden. Otra columna empieza en asc. */
export function siguienteOrden(actual: Orden | null, clave: string): Orden | null {
  if (!actual || actual.clave !== clave) return { clave, direccion: "asc" };
  if (actual.direccion === "asc") return { clave, direccion: "desc" };
  return null;
}

/** Muestra u oculta una columna. Nunca deja la tabla sin columnas visibles. */
export function alternarColumna(
  ocultas: readonly string[],
  clave: string,
  totalColumnas: number,
): string[] {
  if (ocultas.includes(clave)) return ocultas.filter((c) => c !== clave);
  if (ocultas.length + 1 >= totalColumnas) return [...ocultas];
  return [...ocultas, clave];
}

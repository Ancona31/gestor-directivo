/**
 * Borradores de embudos: lo capturado se guarda en ESTE navegador para retomarlo si se cierra
 * el embudo, se pierde la red o vence la sesión. Política (docs/estado/reportes/f1-ingreso-pantallas.md):
 *
 *  - sessionStorage por omisión: vive mientras la pestaña o la app instalada sigan abiertas; al
 *    cerrarlas se borra. Nada de fotos ni de lo que el servidor puede volver a dar.
 *  - Caducan (por omisión a las 12 h, una guardia) y se purgan al leer.
 *  - Un espacio por persona (p. ej. "ingreso:<personal>") para que otra sesión del mismo
 *    dispositivo no los vea en pantalla.
 *  - Se borran al confirmar o al descartar.
 *
 * Todo dentro de try/catch: en navegación privada o con almacenamiento bloqueado el embudo
 * funciona igual, solo no recuerda.
 */

export interface Borrador<T> {
  id: string;
  /** Texto corto para listarlo: "Borrador · Urgencias". */
  titulo: string;
  /** "Paciente Prueba 20 · faltan 6". */
  detalle: string;
  /** ms desde epoch. */
  actualizado: number;
  caduca: number;
  version: number;
  datos: T;
}

export type Almacen = "sesion" | "local";

const PREFIJO = "gd:borradores:";
export const DOCE_HORAS = 12 * 3_600_000;

function almacen(tipo: Almacen): Storage | null {
  try {
    return tipo === "local" ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

function leerTodos<T>(espacio: string, tipo: Almacen): Borrador<T>[] {
  const a = almacen(tipo);
  if (!a) return [];
  try {
    const crudo = JSON.parse(a.getItem(PREFIJO + espacio) ?? "[]") as unknown;
    return Array.isArray(crudo) ? (crudo as Borrador<T>[]) : [];
  } catch {
    return [];
  }
}

function escribirTodos<T>(espacio: string, tipo: Almacen, lista: Borrador<T>[]) {
  const a = almacen(tipo);
  if (!a) return;
  try {
    if (lista.length === 0) a.removeItem(PREFIJO + espacio);
    else a.setItem(PREFIJO + espacio, JSON.stringify(lista));
  } catch {
    // Lleno o bloqueado: no se recuerda, pero no se rompe nada.
  }
}

/** Borradores vigentes de la versión pedida, del más reciente al más viejo. Purga lo vencido. */
export function leerBorradores<T>(
  espacio: string,
  version: number,
  { almacen: tipo = "sesion", ahora = Date.now() }: { almacen?: Almacen; ahora?: number } = {},
): Borrador<T>[] {
  const todos = leerTodos<T>(espacio, tipo);
  const vigentes = todos.filter(
    (b) =>
      b &&
      typeof b.id === "string" &&
      typeof b.caduca === "number" &&
      b.caduca > ahora &&
      b.version === version,
  );
  if (vigentes.length !== todos.length) escribirTodos(espacio, tipo, vigentes);
  return vigentes.sort((a, b) => b.actualizado - a.actualizado);
}

export function guardarBorrador<T>(
  espacio: string,
  b: Omit<Borrador<T>, "actualizado" | "caduca"> & { caduca?: number },
  {
    almacen: tipo = "sesion",
    ahora = Date.now(),
    vida = DOCE_HORAS,
    maximo = 5,
  }: { almacen?: Almacen; ahora?: number; vida?: number; maximo?: number } = {},
) {
  const resto = leerTodos<T>(espacio, tipo).filter((x) => x.id !== b.id);
  const nuevo: Borrador<T> = { ...b, actualizado: ahora, caduca: b.caduca ?? ahora + vida };
  escribirTodos(espacio, tipo, [nuevo, ...resto].slice(0, maximo));
}

export function quitarBorrador(espacio: string, id: string, tipo: Almacen = "sesion") {
  escribirTodos(
    espacio,
    tipo,
    leerTodos(espacio, tipo).filter((x) => x.id !== id),
  );
}

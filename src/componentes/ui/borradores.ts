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

import { casilla, type Donde } from "@/lib/navegacion/pestana";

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

export const DOCE_HORAS = 12 * 3_600_000;

const lugar = (espacio: string, tipo: Donde) => casilla(`gd:borradores:${espacio}`, tipo);

function leerTodos<T>(espacio: string, tipo: Donde): Borrador<T>[] {
  try {
    const crudo = JSON.parse(lugar(espacio, tipo).leer() ?? "[]") as unknown;
    return Array.isArray(crudo) ? (crudo as Borrador<T>[]) : [];
  } catch {
    return [];
  }
}

function escribirTodos<T>(espacio: string, tipo: Donde, lista: Borrador<T>[]) {
  if (lista.length === 0) lugar(espacio, tipo).quitar();
  else lugar(espacio, tipo).poner(JSON.stringify(lista));
}

/** Borradores vigentes de la versión pedida, del más reciente al más viejo. Purga lo vencido. */
export function leerBorradores<T>(
  espacio: string,
  version: number,
  { almacen: tipo = "sesion", ahora = Date.now() }: { almacen?: Donde; ahora?: number } = {},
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
  }: { almacen?: Donde; ahora?: number; vida?: number; maximo?: number } = {},
) {
  const resto = leerTodos<T>(espacio, tipo).filter((x) => x.id !== b.id);
  const nuevo: Borrador<T> = { ...b, actualizado: ahora, caduca: b.caduca ?? ahora + vida };
  escribirTodos(espacio, tipo, [nuevo, ...resto].slice(0, maximo));
}

export function quitarBorrador(espacio: string, id: string, tipo: Donde = "sesion") {
  escribirTodos(
    espacio,
    tipo,
    leerTodos(espacio, tipo).filter((x) => x.id !== id),
  );
}

// ── Reanudar tras una interrupción (bloqueo por inactividad, recarga) ─────────
const REANUDAR = casilla("gd:reanudar");
/** Pasado este tiempo, volver a la pantalla ya no reabre el embudo solo. */
export const VIDA_REANUDAR = 30 * 60_000;

/**
 * Al salir de la página con un embudo a medias (el vigilante del bloqueo hace navegación
 * completa a /desbloquear): anota qué borrador reabrir al volver a esa ruta. Quien cierra el
 * embudo a propósito (✕, Atrás, guardar) no la anota, o la olvida.
 */
export function anotarReanudar(ruta: string, id: string, ahora = Date.now()) {
  // Sin almacenamiento: no se reabre solo, el borrador sigue en la lista.
  REANUDAR.poner(JSON.stringify({ ruta, id, en: ahora }));
}

export function olvidarReanudar() {
  REANUDAR.quitar();
}

/** Si hay una interrupción anotada para esta ruta, devuelve el id del borrador y la consume. */
export function tomarReanudar(ruta: string, ahora = Date.now()): string | null {
  try {
    const crudo = REANUDAR.leer();
    if (!crudo) return null;
    const r = JSON.parse(crudo) as { ruta?: unknown; id?: unknown; en?: unknown };
    if (r.ruta !== ruta || typeof r.id !== "string" || typeof r.en !== "number") return null;
    REANUDAR.quitar();
    return ahora - r.en <= VIDA_REANUDAR ? r.id : null;
  } catch {
    return null;
  }
}

/**
 * Casillas de «Preparar para mañana» marcadas aquí antes de que lleguen los datos del servidor.
 *
 * Defecto (ronda de correcciones del 2 dic, punto 4): la casilla se marcaba, se desmarcaba y
 * volvía a aparecer. Causa: al responder la acción se borraba lo optimista en el acto, pero la
 * actualización que vino después del `await` ya no es parte de la transición (React solo agrupa
 * en la transición lo que ocurre antes del primer `await`): se pintaba de inmediato con los datos
 * VIEJOS (casilla vacía) y un instante después llegaba el `refresh()` de la acción con los nuevos
 * (casilla marcada otra vez). Ahora lo optimista se queda hasta que llega una lectura NUEVA del
 * servidor después de confirmada la acción; si la acción falla, se revierte. Cada toque lleva su
 * número: la respuesta de un toque viejo no pisa uno más reciente.
 */

export interface MarcaOptimista {
  valor: boolean;
  /** Número del toque (el más reciente gana). */
  toque: number;
  /** La base ya lo guardó: se suelta con la siguiente lectura del servidor. */
  confirmada: boolean;
}

export type TareasOptimistas = ReadonlyMap<string, MarcaOptimista>;

export const claveTarea = (cirugiaId: string, tarea: string) => `${cirugiaId}:${tarea}`;

/** Lo que se ve: lo marcado aquí si lo hay; si no, lo que dice el servidor. */
export function valorTarea(m: TareasOptimistas, clave: string, servidor: boolean): boolean {
  return m.get(clave)?.valor ?? servidor;
}

export function marcar(m: TareasOptimistas, clave: string, valor: boolean, toque: number) {
  return new Map(m).set(clave, { valor, toque, confirmada: false });
}

/** La base respondió bien a ese toque (si sigue siendo el último de esa casilla). */
export function confirmar(m: TareasOptimistas, clave: string, toque: number): TareasOptimistas {
  const x = m.get(clave);
  if (!x || x.toque !== toque) return m;
  return new Map(m).set(clave, { ...x, confirmada: true });
}

/** La base rechazó ese toque: vuelve lo del servidor (si sigue siendo el último). */
export function revertir(m: TareasOptimistas, clave: string, toque: number): TareasOptimistas {
  const x = m.get(clave);
  if (!x || x.toque !== toque) return m;
  const n = new Map(m);
  n.delete(clave);
  return n;
}

/** Llegó una lectura nueva del servidor: lo ya confirmado ya viene en ella y se suelta. */
export function soltarConfirmadas(m: TareasOptimistas): TareasOptimistas {
  if (![...m.values()].some((x) => x.confirmada)) return m;
  return new Map([...m].filter(([, x]) => !x.confirmada));
}

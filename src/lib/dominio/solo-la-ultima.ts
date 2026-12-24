/**
 * Búsqueda al escribir: una sola en vuelo y después solo la última. Las acciones del servidor se
 * despachan de una en una; si cada tecla manda la suya, la que importa espera a todas las viejas.
 *
 *  - Pedir otra cancela la que va en camino (la señal): lo que sabe cancelarse (una ruta con fetch)
 *    suelta el turno al instante; lo que no (una acción) lo suelta al contestar.
 *  - Mientras tanto se guarda solo lo último pedido; lo de en medio nunca sale.
 *  - Lo que conteste lo viejo se entrega con SU texto: quien lo pinta sabe que no es lo de ahora.
 */
export type Buscar<T> = (texto: string, senal: AbortSignal) => Promise<T>;

export interface SoloLaUltima {
  pedir: (texto: string) => void;
  /** Olvida lo que espera turno y cancela lo que va en camino. */
  soltar: () => void;
}

export function soloLaUltima<T>(
  buscar: Buscar<T>,
  alLlegar: (texto: string, r: T) => void,
  /** Falló (no si se canceló). */
  alFallar: (texto: string, error: unknown) => void,
): SoloLaUltima {
  let enCurso: AbortController | null = null;
  let siguiente: string | null = null;

  async function lanzar(texto: string) {
    const control = new AbortController();
    enCurso = control;
    try {
      const r = await buscar(texto, control.signal);
      alLlegar(texto, r);
    } catch (error) {
      if (!control.signal.aborted) alFallar(texto, error);
    } finally {
      enCurso = null;
      const otro = siguiente;
      siguiente = null;
      if (otro !== null) void lanzar(otro);
    }
  }

  return {
    pedir(texto) {
      if (!enCurso) return void lanzar(texto);
      siguiente = texto;
      enCurso.abort();
    },
    soltar() {
      siguiente = null;
      enCurso?.abort();
    },
  };
}

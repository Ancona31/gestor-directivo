/**
 * Cuándo se aplican los datos frescos del «en vivo» (l1; Ángel, 6 dic: «la función de en tiempo
 * real… la íbamos a aplicar para toda la app»).
 *
 * Junta lo que avisó el canal (qué pacientes cambiaron, o «algo cambió» sin paciente) y lo aplica
 * de una vez, solo cuando:
 *  - la pestaña está a la vista (oculta, se pausa; al volver, se pone al día), y
 *  - es momento seguro (`seguro`): nadie escribe, no hay hoja ni diálogo abierto, ni envío o
 *    captura en curso. Si no lo es, vuelve a mirar cada `reintentoMs` (y quien lo usa también lo
 *    intenta al cerrar una hoja, soltar el foco o terminar un envío).
 *
 * Lo puro: no toca el DOM ni React; quien lo usa le da cómo saber si es visible y seguro.
 */

/** Lo que se aplica: los pacientes que cambiaron, o todos (un aviso sin paciente o el sondeo). */
export type Lote = ReadonlySet<string> | "todos";

export interface Aplicador {
  /** Anota un aviso: el internamiento que cambió, o null si no se sabe (todos). */
  anotar: (estancia: string | null) => void;
  /** Si hay algo anotado y es buen momento, lo aplica; si no, espera. */
  intentar: () => void;
  /** ¿Hay algo anotado sin aplicar? */
  pendiente: () => boolean;
  /**
   * ¿Ya se intentó y espera (pestaña oculta o momento no seguro)? Solo entonces vale intentarlo al
   * cerrar una hoja, soltar el foco o volver a la pestaña: si la ráfaga aún junta avisos, se le deja
   * juntar (un adelanto pediría datos dos veces y se cruzaría con la navegación).
   */
  esperando: () => boolean;
  /** Se lleva lo anotado sin aplicarlo (lo aplica otro); null si no había nada. */
  tomar: () => Lote | null;
  cancelar: () => void;
}

export function crearAplicador({
  visible,
  seguro,
  aplicar,
  reintentoMs = 1_000,
}: {
  visible: () => boolean;
  seguro: () => boolean;
  aplicar: (lote: Lote) => void;
  reintentoMs?: number;
}): Aplicador {
  let hay = false;
  let espera = false;
  let todos = false;
  const estancias = new Set<string>();
  let reloj: ReturnType<typeof setTimeout> | null = null;

  const parar = () => {
    if (reloj) clearTimeout(reloj);
    reloj = null;
  };
  const tomar = (): Lote | null => {
    parar();
    if (!hay) return null;
    const lote: Lote = todos ? "todos" : new Set(estancias);
    hay = false;
    espera = false;
    todos = false;
    estancias.clear();
    return lote;
  };
  const intentar = () => {
    parar();
    if (!hay) return;
    // Oculta: nada hasta volver (quien lo usa llama a intentar en visibilitychange).
    if (!visible()) {
      espera = true;
      return;
    }
    if (!seguro()) {
      espera = true;
      reloj = setTimeout(intentar, reintentoMs);
      return;
    }
    const lote = tomar();
    if (lote) aplicar(lote);
  };
  return {
    anotar(estancia) {
      hay = true;
      if (estancia === null) todos = true;
      else estancias.add(estancia);
    },
    intentar,
    pendiente: () => hay,
    esperando: () => hay && espera,
    tomar,
    cancelar: () => void tomar(),
  };
}

/** Dos lotes en uno. */
export function unirLotes(a: Lote, b: Lote | null): Lote {
  if (!b) return a;
  return a === "todos" || b === "todos" ? "todos" : new Set([...a, ...b]);
}

/** Versiones por paciente: sube la de cada paciente del lote (o la de todos). */
export interface VersionesEnVivo {
  todos: number;
  por: ReadonlyMap<string, number>;
}

export const VERSIONES_INICIALES: VersionesEnVivo = { todos: 0, por: new Map() };

export function subirVersiones(v: VersionesEnVivo, lote: Lote): VersionesEnVivo {
  if (lote === "todos") return { todos: v.todos + 1, por: v.por };
  if (lote.size === 0) return v;
  const por = new Map(v.por);
  for (const e of lote) por.set(e, (por.get(e) ?? 0) + 1);
  return { todos: v.todos, por };
}

/** La versión de un paciente: cambia si cambió él o si llegó un «algo cambió» sin paciente. */
export function versionDe(v: VersionesEnVivo, estancia: string | null | undefined): number {
  return v.todos + (estancia ? (v.por.get(estancia) ?? 0) : 0);
}

/**
 * Lo que se desliza, visto desde una lista. Si el contenido se acorta con la lista bajada hasta el final, el navegador
 * la regresa solo: en la página nada cambia de lugar, pero a la vista todo baja, y bajo el dedo queda otro. Se reconoce
 * porque ya no cabe lo deslizado que llevaba; deslizar con el dedo (también con inercia o con rebote) nunca pasa de lo
 * que cabe.
 */
type Lugar = readonly [x: number, y: number];
type Desliza = Pick<
  Element,
  | "scrollLeft"
  | "scrollTop"
  | "scrollWidth"
  | "scrollHeight"
  | "clientWidth"
  | "clientHeight"
  | "isConnected"
>;
export interface Salto<E> {
  de: E;
  x: number;
  y: number;
  /** Lo regresó el navegador, no la persona. */
  recorte: boolean;
}

/** Menos que esto es redondeo. */
const REDONDEO_PX = 1;

const cabe = (e: Desliza): Lugar => [
  Math.max(0, e.scrollWidth - e.clientWidth),
  Math.max(0, e.scrollHeight - e.clientHeight),
];
/** El rebote del iPhone pasa de lo que cabe: no cuenta. */
const llevaDe = (e: Desliza): Lugar => {
  const [x, y] = cabe(e);
  return [Math.min(e.scrollLeft, x), Math.min(e.scrollTop, y)];
};

export function loDeslizado<E extends Desliza>() {
  const llevaba = new Map<E, Lugar>();
  const apuntar = (e: E) => void llevaba.set(e, llevaDe(e));
  const recortado = (e: E): boolean => {
    const antes = llevaba.get(e);
    if (!antes || !e.isConnected) return false;
    const [x, y] = cabe(e);
    return antes[0] > x + REDONDEO_PX || antes[1] > y + REDONDEO_PX;
  };
  return {
    apuntar,
    recortado,
    hayRecorte: () => [...llevaba.keys()].some(recortado),
    /** Lo que se deslizó desde lo apuntado, y se vuelve a apuntar. */
    saltos: (): Salto<E>[] =>
      [...llevaba].flatMap(([e, [x, y]]) => {
        const recorte = recortado(e);
        const [xx, yy] = llevaDe(e);
        if (e.isConnected) llevaba.set(e, [xx, yy]);
        else llevaba.delete(e);
        return xx === x && yy === y ? [] : [{ de: e, x: xx - x, y: yy - y, recorte }];
      }),
  };
}

/** Un gesto puede acortar la lista un momento después: el navegador la regresa en otro cuadro, o al acabar de plegarse. */
const DEL_GESTO_MS = 600;

/**
 * ¿Lo que se movió es del gesto de quien mira (plegar, filtrar)? Si con el gesto llegó algo de otra persona, no: ante la
 * duda es ajeno.
 */
export function esDelGesto({
  ahora,
  gesto,
  ajeno,
  enElGesto,
  soloRecorte,
}: {
  ahora: number;
  /** Cuándo empezó el último gesto. */
  gesto: number;
  /** Cuándo llegaron datos, o cambió la página, sin un gesto. */
  ajeno: number;
  /** Todavía es el instante del gesto. */
  enElGesto: boolean;
  /** Nada cambió de lugar en la página: solo se acortó. */
  soloRecorte: boolean;
}): boolean {
  if (enElGesto) return ajeno < gesto;
  return soloRecorte && ahora - gesto < DEL_GESTO_MS && ajeno < gesto - DEL_GESTO_MS;
}

type Contiene = Pick<Node, "contains" | "isConnected">;
/** Si deslizar `s` mueve a `n` a la vista. A lo que está en algo pegado a la pantalla solo lo mueve deslizar eso mismo. */
export const loDesliza = (s: Contiene, n: Contiene, pegado: Contiene | null): boolean =>
  (s.contains(n as Node) || !n.isConnected) && (!pegado || pegado.contains(s as Node));

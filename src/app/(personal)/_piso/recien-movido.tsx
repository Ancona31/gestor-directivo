"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type MouseEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { useAsignados } from "./Asignados";
import { usePiso } from "./contexto";

/** El toque que ya venía en camino cuando otra persona movió la lista no puede caer en otro renglón. */
const DE_PASO_MS = 600;

/** Menos que esto no saca al dedo de su botón. */
const CASI_NADA_PX = 8;

type Lugares = Map<Element, readonly [x: number, y: number]>;
/** Dónde está cada renglón en la página, sin contar lo deslizado ni lo que se anima. */
function medir(raiz: HTMLElement | null, renglon: string): Lugares {
  const donde: Lugares = new Map();
  for (const r of raiz?.querySelectorAll<HTMLElement>(renglon) ?? []) {
    let [x, y] = [0, 0];
    for (let n: HTMLElement | null = r; n; n = n.offsetParent as HTMLElement | null) {
      x += n.offsetLeft;
      y += n.offsetTop;
    }
    donde.set(r, [x, y]);
  }
  return donde;
}

/**
 * Con datos nuevos, los renglones que cambiaron de lugar (o acaban de aparecer) no reciben toques por un
 * momento; los que no se movieron, sí. Lo que mueve la propia persona (abrir una tarjeta, plegar, filtrar) no
 * trae datos nuevos y no espera. `datos`: lo que se leyó; cuenta cuando cambia.
 */
export function useRecienMovidos(
  raiz: RefObject<HTMLElement | null>,
  datos: readonly unknown[],
  renglon: string,
): (e: MouseEvent) => void {
  const antes = useRef<{ datos: readonly unknown[]; donde: Lugares } | null>(null);
  const movidos = useRef<{ son: Set<Element>; hasta: number }>({ son: new Set(), hasta: 0 });
  // Lo que se abre o crece dentro de un renglón recorre a los demás sin que esto se vuelva a pintar.
  const crece = useRef<ResizeObserver | null>(null);
  useEffect(() => {
    if (typeof ResizeObserver === "undefined") return;
    const o = new ResizeObserver(() => {
      if (antes.current) antes.current.donde = medir(raiz.current, renglon);
    });
    crece.current = o;
    o.observe(document.body);
    for (const r of antes.current?.donde.keys() ?? []) o.observe(r);
    return () => {
      crece.current = null;
      o.disconnect();
    };
  }, [raiz, renglon]);
  useLayoutEffect(() => {
    const donde = medir(raiz.current, renglon);
    const previo = antes.current;
    for (const r of donde.keys()) if (!previo?.donde.has(r)) crece.current?.observe(r);
    antes.current = { datos, donde };
    if (!previo || previo.datos.every((d, i) => Object.is(d, datos[i]))) return;
    const son = [...donde].flatMap(([r, [x, y]]) => {
      const era = previo.donde.get(r);
      return era && Math.hypot(x - era[0], y - era[1]) < CASI_NADA_PX ? [] : [r];
    });
    if (!son.length) return;
    const ahora = performance.now();
    if (ahora < movidos.current.hasta) son.push(...movidos.current.son);
    movidos.current = { son: new Set(son), hasta: ahora + DE_PASO_MS };
  });
  return useCallback(
    (e: MouseEvent) => {
      const { son, hasta } = movidos.current;
      if (performance.now() > hasta) return;
      const r = (e.target as HTMLElement).closest(renglon);
      if (!r || !son.has(r)) return;
      e.preventDefault();
      e.stopPropagation();
    },
    [renglon],
  );
}

/** Lo mismo, alrededor de una lista. También cuenta lo que se asigna, que empuja desde arriba. */
export function SinToquesDePaso({
  datos,
  renglon = "li, tr",
  children,
}: {
  datos: unknown;
  renglon?: string;
  children: ReactNode;
}) {
  const raiz = useRef<HTMLDivElement>(null);
  const { lista } = useAsignados();
  // Lo que uno completa se quita de la lista sin esperar a la base: también recorre a los demás.
  const { oculto } = usePiso();
  const alTocar = useRecienMovidos(raiz, [datos, lista, oculto], renglon);
  return (
    <div ref={raiz} className="contents" onClickCapture={alTocar}>
      {children}
    </div>
  );
}

/** Los botones de una lista que se recorre sola: `true` mientras el toque que ya venía pueda caer en otro. */
export function useRecorrida(ids: string): () => boolean {
  const antes = useRef(ids);
  const desde = useRef(Number.NEGATIVE_INFINITY);
  useLayoutEffect(() => {
    if (antes.current === ids) return;
    antes.current = ids;
    desde.current = performance.now();
  }, [ids]);
  return useCallback(() => performance.now() - desde.current < DE_PASO_MS, []);
}

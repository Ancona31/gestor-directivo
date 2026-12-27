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

type Caja = readonly [x: number, y: number, ancho: number, alto: number];
type Lugares = Map<Element, Caja>;
/** Dónde está en la página, sin contar lo deslizado ni lo que se anima. */
function cajaDe(e: HTMLElement): Caja {
  let [x, y] = [0, 0];
  for (let n: HTMLElement | null = e; n; n = n.offsetParent as HTMLElement | null) {
    x += n.offsetLeft;
    y += n.offsetTop;
  }
  return [x, y, e.offsetWidth, e.offsetHeight];
}
const medir = (raiz: HTMLElement | null, renglon: string): Lugares =>
  new Map(
    [...(raiz?.querySelectorAll<HTMLElement>(renglon) ?? [])].map((r) => [r, cajaDe(r)] as const),
  );
/** El punto del clic, en las medidas de `cajaDe`. */
function puntoEn(e: MouseEvent, r: HTMLElement): readonly [number, number] {
  const [visto, [x, y]] = [r.getBoundingClientRect(), cajaDe(r)];
  return [x + e.clientX - visto.left, y + e.clientY - visto.top];
}
const dentro = ([x, y, ancho, alto]: Caja, [px, py]: readonly [number, number], mas = 0) =>
  px >= x - mas && px <= x + ancho + mas && py >= y - mas && py <= y + alto + mas;
/** Con el teclado el clic no trae punto. */
const sinPunto = (e: MouseEvent) => !e.detail && !e.clientX && !e.clientY;

/**
 * Con datos nuevos, los renglones que cambiaron de lugar (o acaban de aparecer) no reciben toques por un
 * momento; los que no se movieron, sí. Lo que mueve la propia persona (abrir una tarjeta, plegar, filtrar) no
 * trae datos nuevos y no espera; tampoco el pendiente que regresa con su «Deshacer», ni el que quedó donde no
 * había ningún renglón: ahí no venía un toque para otro. `datos`: lo que se leyó; cuenta cuando cambia.
 */
export function useRecienMovidos(
  raiz: RefObject<HTMLElement | null>,
  datos: readonly unknown[],
  renglon: string,
): (e: MouseEvent) => void {
  const { regreso } = usePiso();
  const antes = useRef<{ datos: readonly unknown[]; donde: Lugares } | null>(null);
  const movidos = useRef<{ son: Set<Element>; vistas: Lugares[]; hasta: number }>({
    son: new Set(),
    vistas: [],
    hasta: 0,
  });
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
    const { son: ya, vistas, hasta } = movidos.current;
    const siguen = ahora < hasta;
    movidos.current = {
      son: new Set(siguen ? [...son, ...ya] : son),
      vistas: [...(siguen ? vistas : []), previo.donde],
      hasta: ahora + DE_PASO_MS,
    };
  });
  return useCallback(
    (e: MouseEvent) => {
      const { son, vistas, hasta } = movidos.current;
      if (performance.now() > hasta) return;
      const r = (e.target as HTMLElement).closest<HTMLElement>(renglon);
      if (!r || !son.has(r) || regreso(r.dataset.vigente)) return;
      const punto = puntoEn(e, r);
      // Su propio renglón también cuenta: si se movió, ahí puede haber otro de sus botones.
      const habia = vistas.some((v) =>
        [...v].some(([x, caja]) => (x === r || !x.contains(r)) && dentro(caja, punto)),
      );
      if (!habia && !sinPunto(e)) return;
      e.preventDefault();
      e.stopPropagation();
    },
    [renglon, regreso],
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

const BOTON = "button, a";
/** Todo lo de un renglón es del mismo pendiente. */
const RENGLON = "li, [data-franja-prioritarios]";
type Vista = Map<Element | string, Caja>;
/** «Empezar» y «Hecho» de lo elegido son el mismo botón: de quién es lo cuida `useElegido`. */
const cual = (b: HTMLElement) =>
  b.closest<HTMLElement>(RENGLON) ??
  (b.matches("[data-hacer], [data-empezar]")
    ? "principal"
    : b.matches("[data-no-ahora]")
      ? "no-ahora"
      : b);
/** Qué había en ese punto: lo de más adentro. */
function queHabia(vista: Vista, punto: readonly [number, number]) {
  const ahi = [...vista].filter(([, c]) => dentro(c, punto));
  return ahi.sort(([, a], [, b]) => a[2] * a[3] - b[2] * b[3])[0]?.[0];
}

/**
 * Un clic solo cuenta si su renglón (o su botón) ya estaba bajo ese punto desde hace un momento. Así, el que
 * ya venía no cae en otro sin importar qué lo movió: un aviso arriba, un título que creció, la lista. Deslizar
 * la página no cuenta como mover, y lo que la propia persona abre tampoco. El teclado no apunta a un lugar.
 */
export function BajoElDedo({ className, children }: { className: string; children: ReactNode }) {
  const raiz = useRef<HTMLDivElement>(null);
  const ahora = useRef<Vista>(new Map());
  const antes = useRef<{ vista: Vista; hasta: number }[]>([]);
  const abre = useRef(false);
  const mirar = useCallback(() => {
    const vista: Vista = new Map(
      [...(raiz.current?.querySelectorAll<HTMLElement>(BOTON) ?? [])]
        .filter((b) => b.offsetParent)
        .map((b) => [cual(b), cajaDe(b.closest<HTMLElement>(RENGLON) ?? b)] as const),
    );
    const previa = ahora.current;
    const igual =
      vista.size === previa.size &&
      [...vista].every(([b, caja]) => previa.get(b)?.every((n, i) => n === caja[i]));
    if (igual) return;
    ahora.current = vista;
    const t = performance.now();
    if (abre.current) antes.current = [];
    else
      antes.current = [
        ...antes.current.filter((v) => t - v.hasta < DE_PASO_MS),
        { vista: previa, hasta: t },
      ];
  }, []);
  useLayoutEffect(() => {
    mirar();
    antes.current = [];
    // Lo que empuja puede estar fuera de aquí: se mira toda la página.
    const cambia = new MutationObserver(mirar);
    cambia.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributeFilter: ["class", "style", "hidden", "open"],
    });
    const crece = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(mirar);
    crece?.observe(document.body);
    if (raiz.current) crece?.observe(raiz.current);
    return () => {
      cambia.disconnect();
      crece?.disconnect();
    };
  }, [mirar]);
  function alTocar(e: MouseEvent) {
    const b = (e.target as HTMLElement).closest<HTMLElement>(BOTON);
    const yo = raiz.current;
    // Las hojas que se abren desde aquí van aparte.
    if (!b || !yo?.contains(b) || b.closest("dialog") !== yo.closest("dialog")) return;
    if (sinPunto(e)) return;
    mirar();
    const [t, punto, suyo] = [performance.now(), puntoEn(e, b), cual(b)];
    const otro = antes.current.some(({ vista, hasta }) => {
      if (t - hasta >= DE_PASO_MS) return false;
      const habia = queHabia(vista, punto);
      const caja = vista.get(suyo);
      return habia ? habia !== suyo : !caja || !dentro(caja, punto, CASI_NADA_PX);
    });
    if (otro) {
      e.preventDefault();
      e.stopPropagation();
    } else if (b.getAttribute("aria-expanded") === "false") {
      abre.current = true;
      setTimeout(() => (abre.current = false));
    }
  }
  return (
    <div ref={raiz} className={className} onClickCapture={alTocar}>
      {children}
    </div>
  );
}

/** Lo que cambió en su mismo lugar (de quién es): `true` mientras el toque que ya venía pueda caer en eso. */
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

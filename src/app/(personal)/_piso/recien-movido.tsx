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

type Lugar = readonly [x: number, y: number];
type Lugares = Map<Element, Lugar>;
/** Dónde está en la página, sin contar lo deslizado ni lo que se anima. */
function lugarDe(e: HTMLElement): Lugar {
  let [x, y] = [0, 0];
  for (let n: HTMLElement | null = e; n; n = n.offsetParent as HTMLElement | null) {
    x += n.offsetLeft;
    y += n.offsetTop;
  }
  return [x, y];
}
const medir = (raiz: HTMLElement | null, renglon: string): Lugares =>
  new Map(
    [...(raiz?.querySelectorAll<HTMLElement>(renglon) ?? [])].map((r) => [r, lugarDe(r)] as const),
  );

/**
 * Con datos nuevos, los renglones que cambiaron de lugar (o acaban de aparecer) no reciben toques por un
 * momento; los que no se movieron, sí. Lo que mueve la propia persona (abrir una tarjeta, plegar, filtrar) no
 * trae datos nuevos y no espera; tampoco el pendiente que regresa con su «Deshacer». `datos`: lo que se leyó; cuenta cuando cambia.
 */
export function useRecienMovidos(
  raiz: RefObject<HTMLElement | null>,
  datos: readonly unknown[],
  renglon: string,
): (e: MouseEvent) => void {
  const { regreso } = usePiso();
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
      const r = (e.target as HTMLElement).closest<HTMLElement>(renglon);
      if (!r || !son.has(r) || regreso(r.dataset.vigente)) return;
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
type Caja = readonly [...Lugar, ancho: number, alto: number];
type Vista = Map<Element | string, Caja>;
/** «Empezar» y «Hecho» de lo elegido son el mismo botón: de quién es lo cuida `useElegido`. */
const cual = (b: HTMLElement) =>
  b.matches("[data-hacer], [data-empezar]")
    ? "principal"
    : b.matches("[data-no-ahora]")
      ? "no-ahora"
      : b;

/**
 * Un clic solo cuenta si su botón ya estaba bajo ese punto desde hace un momento. Así, el que ya venía no cae
 * en otro renglón sin importar qué lo movió: un aviso arriba, un título que creció, la lista. Deslizar la
 * página no cuenta como mover, y lo que la propia persona abre tampoco. El teclado no apunta a un lugar.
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
        .map((b) => [cual(b), [...lugarDe(b), b.offsetWidth, b.offsetHeight]] as const),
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
    if (!e.detail && !e.clientX && !e.clientY) return;
    mirar();
    const [t, r, [x, y]] = [performance.now(), b.getBoundingClientRect(), lugarDe(b)];
    const [px, py] = [x + e.clientX - r.left, y + e.clientY - r.top];
    const otro = antes.current.some(({ vista, hasta }) => {
      if (t - hasta >= DE_PASO_MS) return false;
      const c = vista.get(cual(b));
      return (
        !c ||
        px < c[0] - CASI_NADA_PX ||
        px > c[0] + c[2] + CASI_NADA_PX ||
        py < c[1] - CASI_NADA_PX ||
        py > c[1] + c[3] + CASI_NADA_PX
      );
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

"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { useAsignados } from "./Asignados";
import { usePiso } from "./contexto";
import { useLoEsperado } from "./esperados";
import { CUENTA_NUEVA, juzgar, type Partes } from "@/lib/dominio/pendientera/esperados";

/** El toque que ya venía en camino cuando otra persona movió la lista no puede caer en otro renglón. */
export const DE_PASO_MS = 600;

/** Lo que tarda en acomodarse la pantalla tras lo que hizo la propia persona. */
const SE_ACOMODA_MS = 600;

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
/** El alto del renglón sin contar el detalle que se abre dentro. */
const sinDetalle = (r: HTMLElement) =>
  r.offsetHeight - (r.querySelector<HTMLElement>("[data-panel-pendiente]")?.offsetHeight ?? 0);
/** El punto del clic, en las medidas de `cajaDe`. */
function puntoEn(e: MouseEvent, r: HTMLElement): readonly [number, number] {
  const [visto, [x, y]] = [r.getBoundingClientRect(), cajaDe(r)];
  return [x + e.clientX - visto.left, y + e.clientY - visto.top];
}
const dentro = ([x, y, ancho, alto]: Caja, [px, py]: readonly [number, number], mas = 0) =>
  px >= x - mas && px <= x + ancho + mas && py >= y - mas && py <= y + alto + mas;
/** Con el teclado el clic no trae punto. */
const sinPunto = (e: MouseEvent) => !e.detail && !e.clientX && !e.clientY;

/** De quién es lo que cambió entre dos lecturas (`pendientera/esperados.ts`). */
export interface DeQuien {
  /** Solo confirma lo que se completó aquí: nada frena. */
  soloConfirma: boolean;
  /** Los pendientes a los que quien mira les agregó una foto aquí, si no cambió nada más. */
  conMiFoto: ReadonlySet<string>;
}

/**
 * Con datos nuevos, por un momento no recibe toques el renglón que cambió de lugar (o acaba de aparecer), ni la
 * parte de otro que creció donde antes había uno distinto; lo que ya era suyo, sí. Lo que mueve la propia persona
 * (abrir una tarjeta, plegar, filtrar) no trae datos nuevos y no espera; tampoco el pendiente que regresa con su
 * «Deshacer», ni el que quedó donde no había ningún renglón: ahí no venía un toque para otro. `datos`: lo que se
 * leyó; cuenta cuando cambia, salvo que `deQuien` diga que solo confirma lo que se hizo aquí.
 */
export function useRecienMovidos(
  raiz: RefObject<HTMLElement | null>,
  datos: readonly unknown[],
  renglon: string,
  deQuien?: (antes: readonly unknown[]) => DeQuien,
): (e: MouseEvent) => void {
  const { regreso } = usePiso();
  const antes = useRef<{ datos: readonly unknown[]; donde: Lugares } | null>(null);
  const cambios = useRef<
    { movidos: Set<Element>; suyo: Element | null; habia: Lugares; hasta: number }[]
  >([]);
  /** El último que tocó quien mira, y cuánto mide sin su detalle abierto. */
  const tocado = useRef<{ r: HTMLElement; cerrado: number } | null>(null);
  // Lo que se abre o crece dentro de un renglón recorre a los demás sin que esto se vuelva a pintar.
  const crece = useRef<ResizeObserver | null>(null);
  useEffect(() => {
    if (typeof ResizeObserver === "undefined") return;
    const otraVez = () => {
      if (antes.current) antes.current.donde = medir(raiz.current, renglon);
    };
    const o = new ResizeObserver(otraVez);
    window.addEventListener("resize", otraVez);
    crece.current = o;
    o.observe(document.body);
    for (const r of antes.current?.donde.keys() ?? []) o.observe(r);
    return () => {
      crece.current = null;
      o.disconnect();
      window.removeEventListener("resize", otraVez);
    };
  }, [raiz, renglon]);
  useLayoutEffect(() => {
    const donde = medir(raiz.current, renglon);
    const previo = antes.current;
    for (const r of donde.keys()) if (!previo?.donde.has(r)) crece.current?.observe(r);
    antes.current = { datos, donde };
    if (!previo || previo.datos.every((d, i) => Object.is(d, datos[i]))) return;
    const mio = deQuien?.(previo.datos);
    if (mio?.soloConfirma) return;
    const habia = previo.donde;
    const igual = (n: Element, desde: number, hasta: number) => {
      const [es, era] = [donde.get(n)!.slice(desde, hasta), habia.get(n)?.slice(desde, hasta)];
      return era && Math.hypot(es[0] - era[0], es[1] - era[1]) < CASI_NADA_PX;
    };
    const renglones = [...donde.keys()];
    if (renglones.every((n) => igual(n, 0, 2) && igual(n, 2, 4))) return;
    // El que la persona tiene abierto y creció por dentro con la foto que ella tomó; con la de otra persona, frena.
    const t = tocado.current;
    const suyo =
      t &&
      mio?.conMiFoto.has(t.r.dataset.vigente ?? "") &&
      Math.abs(sinDetalle(t.r) - t.cerrado) < CASI_NADA_PX
        ? t.r
        : null;
    const ahora = performance.now();
    cambios.current = [
      ...cambios.current.filter((c) => ahora < c.hasta),
      {
        movidos: new Set(renglones.filter((n) => !igual(n, 0, 2))),
        suyo,
        habia,
        hasta: ahora + DE_PASO_MS,
      },
    ];
  });
  return useCallback(
    (e: MouseEvent) => {
      const ahora = performance.now();
      const vigentes = cambios.current.filter((c) => ahora < c.hasta);
      const r = (e.target as HTMLElement).closest<HTMLElement>(renglon);
      if (!r) return;
      const entero = r.closest<HTMLElement>("[data-vigente]") ?? r;
      tocado.current = { r: entero, cerrado: sinDetalle(entero) };
      if (!vigentes.length || regreso(r.dataset.vigente)) return;
      const punto = puntoEn(e, r);
      const deOtro = vigentes.some(({ movidos, suyo, habia }) => {
        const movido = movidos.has(r);
        if (sinPunto(e) || (r === suyo && !movido)) return movido;
        return [...habia].some(
          ([n, caja]) =>
            dentro(caja, punto) &&
            // El suyo cuenta si se movió: ahí puede haber otro de sus botones. Los que lo contienen, no.
            (n === r ? movido : !n.contains(r) && (movido || !r.contains(n))),
        );
      });
      if (!deOtro) return;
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

/** Quién cambió lo que se ve: cuántas veces lo cambió algo ajeno, y lo que cambia con cada acto propio. */
export interface Cambios {
  ajeno: number;
  propio: string;
  /** Un acto propio va en camino. */
  ocupado: boolean;
}
/**
 * `partes`: lo leído. Lo que cambia ahí es ajeno, salvo lo que produjo un acto de esta pantalla, una vez cada uno
 * (`pendientera/esperados.ts`). `actos`: lo que hace sin que la base cambie.
 */
export function useCambios(partes: Partes, actos: string, ocupado: boolean): Cambios {
  const { esperados } = usePiso();
  const { lista, actos: cuantos } = useLoEsperado(esperados);
  const clave = JSON.stringify(partes);
  const [antes, setAntes] = useState({ clave, partes, ajeno: 0, suyo: 0, cuenta: CUENTA_NUEVA });
  if (antes.clave !== clave) {
    const { ajeno, propio, cuenta } = juzgar(antes.partes, partes, lista, antes.cuenta);
    setAntes({
      clave,
      partes,
      ajeno: antes.ajeno + (ajeno ? 1 : 0),
      suyo: antes.suyo + (propio ? 1 : 0),
      cuenta,
    });
  }
  return { ajeno: antes.ajeno, propio: `${antes.suyo};${cuantos};${actos}`, ocupado };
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
 * ya venía no cae en otro sin importar qué lo movió: un aviso arriba, un título que creció, la lista. Lo que mueve
 * la propia persona no cuenta: lo que guarda, deslizar, abrir algo, girar, el teclado o el tamaño de la ventana.
 * Si en ese momento también cambió algo ajeno, sí. El teclado no apunta a un lugar.
 */
export function BajoElDedo({
  cambios: { ajeno, propio, ocupado },
  className,
  children,
}: {
  cambios: Cambios;
  className: string;
  children: ReactNode;
}) {
  const raiz = useRef<HTMLDivElement>(null);
  const ahora = useRef<Vista>(new Map());
  const antes = useRef<{ vista: Vista; hasta: number }[]>([]);
  const abre = useRef(false);
  const pantalla = useRef("");
  const seAcomoda = useRef(Number.NEGATIVE_INFINITY);
  const mirar = useCallback((hubo?: readonly MutationRecord[], llego = false) => {
    const t = performance.now();
    const mide = [innerWidth, innerHeight, visualViewport?.height].join();
    if (mide !== pantalla.current || hubo?.some((c) => c.attributeName === "open"))
      seAcomoda.current = Math.max(seAcomoda.current, t + SE_ACOMODA_MS);
    pantalla.current = mide;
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
    if (abre.current) antes.current = [];
    else if (llego || t > seAcomoda.current)
      antes.current = [
        ...antes.current.filter((v) => t - v.hasta < DE_PASO_MS),
        { vista: previa, hasta: t },
      ];
  }, []);
  // Cada lectura trae otra lista: cuenta si cambió lo que dice.
  const asignados = JSON.stringify(useAsignados().lista);
  const vistos = useRef(propio);
  useLayoutEffect(() => {
    const igual = vistos.current === propio && !ocupado && seAcomoda.current !== Infinity;
    vistos.current = propio;
    if (!igual) seAcomoda.current = ocupado ? Infinity : performance.now() + SE_ACOMODA_MS;
  }, [propio, ocupado]);
  useLayoutEffect(() => mirar(undefined, true), [mirar, ajeno, asignados]);
  useLayoutEffect(() => {
    mirar();
    antes.current = [];
    // Lo que empuja puede estar fuera de aquí: se mira toda la página.
    const cambia = new MutationObserver((c) => mirar(c));
    cambia.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributeFilter: ["class", "style", "hidden", "open"],
    });
    const crece = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => mirar());
    const mide = () => mirar();
    window.addEventListener("resize", mide);
    window.visualViewport?.addEventListener("resize", mide);
    crece?.observe(document.body);
    if (raiz.current) crece?.observe(raiz.current);
    return () => {
      cambia.disconnect();
      crece?.disconnect();
      window.removeEventListener("resize", mide);
      window.visualViewport?.removeEventListener("resize", mide);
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
export function useRecorrida(ids: string, { ajeno, propio, ocupado }: Cambios): () => boolean {
  const antes = useRef({ ids, ajeno, propio, ocupado });
  const desde = useRef(Number.NEGATIVE_INFINITY);
  const suyo = useRef(Number.NEGATIVE_INFINITY);
  useLayoutEffect(() => {
    const a = antes.current;
    antes.current = { ids, ajeno, propio, ocupado };
    const ahora = performance.now();
    if (a.propio !== propio || a.ocupado || ocupado) suyo.current = ahora;
    if (a.ids === ids || (a.ajeno === ajeno && ahora - suyo.current < SE_ACOMODA_MS)) return;
    desde.current = ahora;
  }, [ids, ajeno, propio, ocupado]);
  return useCallback(() => performance.now() - desde.current < DE_PASO_MS, []);
}

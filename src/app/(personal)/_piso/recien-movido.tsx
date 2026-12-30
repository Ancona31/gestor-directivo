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
import { RECIEN_PROPIO_MS } from "@/lib/dominio/pendientera/toque-propio";
import { loDeslizado, type Salto } from "./recorte";
import { useEspera } from "./espera-propia";
import { CUENTA_NUEVA, juzgar, type Partes } from "@/lib/dominio/pendientera/esperados";

/** El toque que ya venía en camino cuando otra persona movió la lista no puede caer en otro renglón. */
export const DE_PASO_MS = 600;

/** Lo que tarda en acomodarse la pantalla tras lo que hizo la propia persona. */
const SE_ACOMODA_MS = 600;

/** Menos que esto no saca al dedo de su botón. */
const CASI_NADA_PX = 8;

type Caja = readonly [x: number, y: number, ancho: number, alto: number];
/** De quién es: su pendiente, el encabezado de la tabla, o el renglón mismo donde no se sabe. */
type Lugares = Map<Element, { de: Element | string; caja: Caja }>;
/** Dónde está en la página, sin contar lo deslizado ni lo que se anima. */
function lugarDe(
  e: HTMLElement,
  vistos?: Map<Element, readonly [number, number]>,
): readonly [number, number] {
  const ya = vistos?.get(e);
  if (ya) return ya;
  const de = e.offsetParent as HTMLElement | null;
  const [x, y] = de ? lugarDe(de, vistos) : [0, 0];
  const lugar = [x + e.offsetLeft, y + e.offsetTop] as const;
  vistos?.set(e, lugar);
  return lugar;
}
const cajaDe = (e: HTMLElement, vistos?: Map<Element, readonly [number, number]>): Caja => [
  ...lugarDe(e, vistos),
  e.offsetWidth,
  e.offsetHeight,
];
const suRenglon = (e: HTMLElement) => e.closest<HTMLElement>("[data-vigente]") ?? e;
/** El encabezado es el mismo aunque la tabla se monte de nuevo al cambiar de vista: ahí se ordena en el acto. */
const deQuien = (suyo: HTMLElement) =>
  suyo.dataset.vigente ?? (suyo.parentElement?.tagName === "THEAD" ? "encabezado" : suyo);
function medir(raiz: HTMLElement | null, renglon: string): Lugares {
  // Lo que comparten los renglones se mide una vez.
  const vistos = new Map<Element, readonly [number, number]>();
  return new Map(
    [...(raiz?.querySelectorAll<HTMLElement>(renglon) ?? [])]
      .filter((r) => r.offsetHeight)
      .map((r) => [r, { de: deQuien(suRenglon(r)), caja: cajaDe(r, vistos) }] as const),
  );
}
/**
 * Lo que el navegador deslizó junto con el cambio (si arriba se va un renglón, compensa para que lo que se ve siga en
 * su lugar): cada caja pasa a donde estaría hoy el punto de la pantalla que ocupaba.
 */
function comoSeVeia(habia: Lugares, saltos: readonly Salto<Element>[]): Lugares {
  if (!saltos.length) return habia;
  return new Map(
    [...habia].map(([n, { de, caja }]) => {
      let [x, y] = caja;
      for (const s of saltos)
        if (s.de.contains(n) || !n.isConnected) {
          x += s.x;
          y += s.y;
        }
      return [n, { de, caja: [x, y, caja[2], caja[3]] as const }] as const;
    }),
  );
}
/** El punto del clic, en las medidas de `cajaDe`. */
function puntoEn(e: MouseEvent, r: HTMLElement): readonly [number, number] {
  const [visto, [x, y]] = [r.getBoundingClientRect(), cajaDe(r)];
  return [x + e.clientX - visto.left, y + e.clientY - visto.top];
}
const dentro = ([x, y, ancho, alto]: Caja, [px, py]: readonly [number, number], mas = 0) =>
  px >= x - mas && px <= x + ancho + mas && py >= y - mas && py <= y + alto + mas;
/** Con el teclado el clic no trae punto. */
export const sinPunto = (e: MouseEvent) => !e.detail && !e.clientX && !e.clientY;

/** Tras abrir o plegar uno mismo: antes de esto nadie alcanza a leer lo que quedó bajo el dedo. */
const RECIEN_ABIERTO_MS = 300;

/** Lo que hace la persona en la pantalla. */
const GESTOS = ["click", "keydown", "input"] as const;
/** Con `gesto` y `confirma`, el que se recorrió recibe siempre lo que ya caía en él. */
type Motivo = "datos" | "confirma" | "gesto" | "otro";

/**
 * Cuando un renglón cambia de lugar o de alto, por un momento un toque cuenta solo si ese punto era del mismo
 * pendiente antes y después. Da igual qué lo movió: datos nuevos, una foto que se agrega o se quita, algo que se
 * vuelve a leer aparte, un error, un aviso arriba, girar, una imagen o la letra que llegan tarde. Lo que se mueve en
 * el mismo instante de un gesto (abrir una tarjeta, plegar, filtrar) espera menos, y solo donde quedó otro. No
 * espera el pendiente que regresa con su «Deshacer», ni lo que quedó donde no había ningún renglón. `datos`: lo
 * que se leyó; si con eso algo cambia de lugar es lo mismo aunque coincida con un gesto.
 */
export function useRecienMovidos(
  raiz: RefObject<HTMLElement | null>,
  datos: readonly unknown[],
  renglon: string,
  /** Entre lo que había y lo de ahora, solo se confirmó lo que se completó aquí: el que se recorrió sí recibe lo suyo. */
  soloConfirma?: (antes: readonly unknown[]) => boolean,
): (e: MouseEvent) => void {
  const { regreso } = usePiso();
  const antes = useRef<{ datos: readonly unknown[]; donde: Lugares } | null>(null);
  const cambios = useRef<{ movidos: Set<Element>; habia: Lugares; con: Motivo; hasta: number }[]>(
    [],
  );
  const gesto = useRef(false);
  /** Ya se ve como va a quedar. Al cargar, el servidor no sabe si es teléfono o computadora: acomodarse a la
   * pantalla es parte del primer pintado, y antes de eso ningún toque servía. */
  const pintada = useRef(false);
  const crece = useRef<ResizeObserver | null>(null);
  /** Cuánto llevaba deslizado cada parte la última vez que se deslizó. */
  const [deslizado] = useState(() => loDeslizado<Element>());
  const mirar = useCallback(
    (porque?: "datos" | "confirma") => {
      const previo = antes.current;
      if (!previo) return;
      const donde = medir(raiz.current, renglon);
      const enPagina = previo.donde;
      previo.donde = donde;
      for (const r of donde.keys()) if (!enPagina.has(r)) crece.current?.observe(r);
      if (!pintada.current) return;
      const con: Motivo = porque ?? (gesto.current ? "gesto" : "otro");
      const igual = (a: Caja, b: Caja | undefined, desde: number) =>
        b && Math.hypot(a[desde] - b[desde], a[desde + 1] - b[desde + 1]) < CASI_NADA_PX;
      // Casi siempre nada cambió.
      const nadaCambio = [...donde].every(([n, { caja }]) => {
        const era = enPagina.get(n)?.caja;
        return igual(caja, era, 0) && igual(caja, era, 2);
      });
      const recorte = deslizado.hayRecorte();
      if (nadaCambio && !recorte) {
        // De poco en poco también se recorre.
        if (donde.size === enPagina.size) previo.donde = enPagina;
        return;
      }
      const saltos = deslizado.saltos();
      const habia = comoSeVeia(enPagina, saltos);
      const recortes = saltos.filter((s) => s.recorte);
      const cajas = (l: Lugares) => {
        // El mismo pendiente (o el encabezado) puede pintarse de nuevo en su lugar.
        const suyas = new Map(
          [...l].map(([n, { de, caja }]) => [deQuien(n as HTMLElement) === de ? de : n, caja]),
        );
        return (n: Element) => l.get(n)?.caja ?? suyas.get(donde.get(n)!.de);
      };
      const [enLaPagina, aLaVista] = [cajas(enPagina), cajas(habia)];
      // Se movió si cambió de lugar en la página y también a la vista: deslizar o compensar no mueven nada. Lo que
      // el navegador regresó porque ya no cabía se movió aunque en la página siga en su lugar.
      const quieto = (n: Element, desde: number) =>
        (igual(donde.get(n)!.caja, enLaPagina(n), desde) &&
          !recortes.some((s) => s.de.contains(n))) ||
        igual(donde.get(n)!.caja, aLaVista(n), desde);
      const cambio = [...donde.keys()].filter((n) => !quieto(n, 0) || !quieto(n, 2));
      if (!cambio.length) return;
      const ahora = performance.now();
      cambios.current = [
        ...cambios.current
          .filter((c) => ahora < c.hasta)
          .map((c) => ({ ...c, habia: comoSeVeia(c.habia, recortes) })),
        {
          movidos: new Set(cambio.filter((n) => !quieto(n, 0))),
          habia,
          con,
          hasta: ahora + (con === "gesto" ? RECIEN_ABIERTO_MS : DE_PASO_MS),
        },
      ];
    },
    [raiz, renglon, deslizado],
  );
  useEffect(() => {
    let cuadro = 0;
    const alPintar = setTimeout(() => {
      mirar();
      pintada.current = true;
    });
    // Antes de que se pinte, y una vez por cuadro.
    const enEsteCuadro = () => {
      cuadro ||= requestAnimationFrame(() => {
        cuadro = 0;
        mirar();
      });
    };
    const alGesto = () => {
      // Lo que ya había cambiado no es de este gesto.
      if (!gesto.current) mirar();
      gesto.current = true;
      setTimeout(() => {
        mirar();
        gesto.current = false;
      });
    };
    const alDeslizar = (e?: Event) => {
      const d = e?.target instanceof Element ? e.target : document.scrollingElement;
      if (!d) return;
      // El navegador también avisa así cuando lo regresó él.
      if (deslizado.recortado(d)) mirar();
      deslizado.apuntar(d);
    };
    alDeslizar();
    const cambia = new MutationObserver(enEsteCuadro);
    cambia.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributeFilter: ["class", "style", "hidden", "open"],
    });
    const o = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => mirar());
    crece.current = o;
    o?.observe(document.body);
    for (const r of antes.current?.donde.keys() ?? []) o?.observe(r);
    // Una imagen o la letra que llegan tarde empujan sin que cambie nada en la página.
    document.addEventListener("load", enEsteCuadro, true);
    document.fonts?.addEventListener("loadingdone", enEsteCuadro);
    window.addEventListener("resize", enEsteCuadro);
    window.addEventListener("scroll", alDeslizar, { capture: true, passive: true });
    for (const g of GESTOS) window.addEventListener(g, alGesto, true);
    return () => {
      clearTimeout(alPintar);
      cancelAnimationFrame(cuadro);
      crece.current = null;
      cambia.disconnect();
      o?.disconnect();
      document.removeEventListener("load", enEsteCuadro, true);
      document.fonts?.removeEventListener("loadingdone", enEsteCuadro);
      window.removeEventListener("resize", enEsteCuadro);
      window.removeEventListener("scroll", alDeslizar, { capture: true });
      for (const g of GESTOS) window.removeEventListener(g, alGesto, true);
    };
  }, [mirar, deslizado]);
  useLayoutEffect(() => {
    const previo = antes.current;
    if (!previo) {
      antes.current = { datos, donde: medir(raiz.current, renglon) };
      return;
    }
    const leidos = previo.datos;
    previo.datos = datos;
    if (leidos.every((d, i) => Object.is(d, datos[i]))) mirar();
    else mirar(soloConfirma?.(leidos) ? "confirma" : "datos");
  });
  return useCallback(
    (e: MouseEvent) => {
      const ahora = performance.now();
      const vigentes = cambios.current.filter((c) => ahora < c.hasta);
      const r = (e.target as HTMLElement).closest<HTMLElement>(renglon);
      if (!r || !vigentes.length) return;
      const suyo = suRenglon(r);
      if (regreso(suyo.dataset.vigente)) return;
      const [punto, yo] = [puntoEn(e, r), deQuien(suyo)];
      const b = (e.target as HTMLElement).closest<HTMLElement>(BOTON);
      const deOtro = vigentes.some(({ movidos, habia, con }) => {
        const movido = movidos.has(suyo);
        const era = habia.get(suyo)?.caja;
        // Del que se movió no cuenta otro de sus botones: donde estaba «Sigue igual» no se abre su ficha. En su tarjeta
        // abierta, que tiene varios, solo cuenta el que ya estaba en ese punto.
        const otroBoton = () => {
          if (con === "gesto" || con === "confirma" || !b) return false;
          const es = cajaDe(suyo);
          const estabaAhi = (uno: HTMLElement) => {
            const [x, y, ancho, alto] = cajaDe(uno);
            return !!era && dentro([x + era[0] - es[0], y + era[1] - es[1], ancho, alto], punto);
          };
          if (b.closest("[data-panel-pendiente]")) return !estabaAhi(b);
          return (
            !estabaAhi(b) &&
            [...suyo.querySelectorAll<HTMLElement>(BOTON)].some((o) => o !== b && estabaAhi(o))
          );
        };
        // El foco va con su renglón: solo con datos nuevos pudo pasar a otro.
        if (sinPunto(e)) return movido && con === "datos";
        return [...habia].some(
          ([n, { de, caja }]) =>
            dentro(caja, punto) &&
            // El suyo cuenta aunque se haya movido. Los que lo contienen no estorban.
            (de === yo ? movido && otroBoton() : !n.contains(r) && (movido || !r.contains(n))),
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
  const [deslizado] = useState(() => loDeslizado<Element>());
  const seAcomoda = useRef(Number.NEGATIVE_INFINITY);
  const mirar = useCallback(
    (hubo?: readonly MutationRecord[], llego = false) => {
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
      // Si el navegador regresó la página porque ya no cabía, todo bajó a la vista aunque siga en su lugar.
      let [dx, dy] = [0, 0];
      for (const s of deslizado.saltos())
        if (s.recorte && s.de.contains(raiz.current)) {
          dx += s.x;
          dy += s.y;
        }
      const recorrer = (v: Vista): Vista =>
        dx || dy ? new Map([...v].map(([b, [x, y, an, al]]) => [b, [x + dx, y + dy, an, al]])) : v;
      const previa = recorrer(ahora.current);
      const igual =
        vista.size === previa.size &&
        [...vista].every(([b, caja]) => previa.get(b)?.every((n, i) => n === caja[i]));
      if (igual) return;
      ahora.current = vista;
      if (abre.current) antes.current = [];
      else if (llego || t > seAcomoda.current)
        antes.current = [
          ...antes.current
            .filter((v) => t - v.hasta < DE_PASO_MS)
            .map((v) => ({ ...v, vista: recorrer(v.vista) })),
          { vista: previa, hasta: t },
        ];
    },
    [deslizado],
  );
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
    const alDeslizar = (e?: Event) => {
      const d = e?.target instanceof Element ? e.target : document.scrollingElement;
      if (!d) return;
      if (deslizado.recortado(d)) mirar();
      deslizado.apuntar(d);
    };
    alDeslizar();
    window.addEventListener("scroll", alDeslizar, { capture: true, passive: true });
    window.addEventListener("resize", mide);
    window.visualViewport?.addEventListener("resize", mide);
    // Lo que se ensancha o se angosta con animación (el punto de la cama elegida) termina sin que cambie nada más.
    document.addEventListener("transitionend", mide, true);
    crece?.observe(document.body);
    if (raiz.current) crece?.observe(raiz.current);
    return () => {
      cambia.disconnect();
      crece?.disconnect();
      window.removeEventListener("scroll", alDeslizar, { capture: true });
      window.removeEventListener("resize", mide);
      window.visualViewport?.removeEventListener("resize", mide);
      document.removeEventListener("transitionend", mide, true);
    };
  }, [mirar, deslizado]);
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

/**
 * Lo que cambió en su mismo lugar (de quién es): `ajeno()` y `propio()` son `true` mientras el toque que ya venía
 * pueda caer en eso. Lo propio es el segundo de un doble toque (`pendientera/toque-propio.ts`).
 */
export function useRecorrida(ids: string, { ajeno, propio, ocupado }: Cambios) {
  const antes = useRef({ ids, ajeno, propio, ocupado });
  const deOtro = useEspera(DE_PASO_MS);
  const mio = useEspera(RECIEN_PROPIO_MS);
  const suyo = useRef(Number.NEGATIVE_INFINITY);
  useLayoutEffect(() => {
    const a = antes.current;
    antes.current = { ids, ajeno, propio, ocupado };
    const ahora = performance.now();
    if (a.propio !== propio || a.ocupado || ocupado) suyo.current = ahora;
    if (a.ids === ids) return;
    if (a.ajeno === ajeno && ahora - suyo.current < SE_ACOMODA_MS) mio.empezar();
    else deOtro.empezar();
  }, [ids, ajeno, propio, ocupado, deOtro, mio]);
  return { ajeno: deOtro.corre, propio: mio.corre };
}

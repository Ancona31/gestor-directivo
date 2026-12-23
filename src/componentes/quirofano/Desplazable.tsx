"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  type CSSProperties,
  type ReactNode,
} from "react";

export interface PropsDesplazable {
  children: ReactNode;
  /** Ancho (px) de la columna fija de la izquierda: la barra horizontal empieza después. */
  fija?: number;
  /** Alto máximo (CSS) si también se desplaza hacia abajo. */
  altoMaximo?: string;
  /**
   * Llena el alto de su contenedor (que debe ser flex en columna con alto definido) y se desplaza
   * por dentro en los dos ejes (QY: el tablero ocupa todo el panel).
   */
  llenar?: boolean;
  /** Alto (px) del renglón fijo de arriba: la barra vertical empieza después. */
  fijaArriba?: number;
  className?: string;
  /** Clases de la caja que se desplaza (la de adentro). */
  claseInterior?: string;
  style?: CSSProperties;
  "aria-label"?: string;
  /** Atributos de datos de la caja que se desplaza. */
  datos?: Record<`data-${string}`, string>;
}

/** Milisegundos que la barra sigue visible después del último desplazamiento. */
const VISIBLE_MS = 800;

/**
 * Contenedor que se desplaza por dentro (de lado, y hacia abajo si tiene alto máximo) con barras
 * propias, delgadas, que siguen el tema y SOLO aparecen mientras se desplaza (Ángel, 10-dic). La
 * página nunca se desplaza de lado: lo ancho se desplaza aquí dentro. Las barras se pueden
 * arrastrar con el ratón. Marca con sombra el borde por donde hay más.
 */
export const Desplazable = forwardRef<HTMLDivElement, PropsDesplazable>(function Desplazable(
  {
    children,
    fija = 0,
    fijaArriba = 0,
    altoMaximo,
    llenar = false,
    className,
    claseInterior,
    style,
    datos,
    ...resto
  },
  ref,
) {
  const envoltura = useRef<HTMLDivElement>(null);
  const caja = useRef<HTMLDivElement>(null);
  const barraX = useRef<HTMLSpanElement>(null);
  const barraY = useRef<HTMLSpanElement>(null);
  const temporizador = useRef<number | null>(null);
  const arrastre = useRef<{ eje: "x" | "y"; p: number; s: number } | null>(null);
  useImperativeHandle(ref, () => caja.current as HTMLDivElement);

  const colocar = useCallback(() => {
    const el = caja.current;
    const w = envoltura.current;
    if (!el || !w) return { x: false, y: false };
    const cw = el.clientWidth;
    const ch = el.clientHeight;
    const sw = el.scrollWidth;
    const sh = el.scrollHeight;
    const ox = sw > cw + 1;
    const oy = sh > ch + 1;
    if (ox) w.setAttribute("data-mas-izq", "");
    if (!ox || el.scrollLeft <= 1) w.removeAttribute("data-mas-izq");
    if (ox && el.scrollLeft < sw - cw - 1) w.setAttribute("data-mas-der", "");
    else w.removeAttribute("data-mas-der");
    const bx = barraX.current;
    const by = barraY.current;
    if (bx) {
      bx.hidden = !ox;
      if (ox) {
        const largo = cw - fija - 8 - (oy ? 10 : 0);
        const pulgar = Math.max(36, Math.round((largo * cw) / sw));
        bx.style.left = `${fija + 4}px`;
        bx.style.top = `${ch - 10}px`;
        bx.style.width = `${largo}px`;
        const i = bx.firstElementChild as HTMLElement;
        i.style.width = `${pulgar}px`;
        i.style.transform = `translateX(${Math.round(((largo - pulgar) * el.scrollLeft) / (sw - cw))}px)`;
      }
    }
    if (by) {
      by.hidden = !oy;
      if (oy) {
        const largo = ch - fijaArriba - 8 - (ox ? 10 : 0);
        const pulgar = Math.max(36, Math.round((largo * ch) / sh));
        by.style.left = `${cw - 10}px`;
        by.style.top = `${fijaArriba + 4}px`;
        by.style.height = `${largo}px`;
        const i = by.firstElementChild as HTMLElement;
        i.style.height = `${pulgar}px`;
        i.style.transform = `translateY(${Math.round(((largo - pulgar) * el.scrollTop) / (sh - ch))}px)`;
      }
    }
    return { x: ox, y: oy };
  }, [fija, fijaArriba]);

  const mostrar = useCallback(() => {
    const o = colocar();
    if (!o.x && !o.y) return;
    barraX.current?.setAttribute("data-visible", "");
    barraY.current?.setAttribute("data-visible", "");
    if (temporizador.current !== null) window.clearTimeout(temporizador.current);
    temporizador.current = window.setTimeout(() => {
      if (arrastre.current) return;
      barraX.current?.removeAttribute("data-visible");
      barraY.current?.removeAttribute("data-visible");
    }, VISIBLE_MS);
  }, [colocar]);

  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    colocar();
    const alDesplazar = () => mostrar();
    el.addEventListener("scroll", alDesplazar, { passive: true });
    const obs = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => colocar()) : null;
    obs?.observe(el);
    if (el.firstElementChild) obs?.observe(el.firstElementChild);
    return () => {
      el.removeEventListener("scroll", alDesplazar);
      obs?.disconnect();
      if (temporizador.current !== null) window.clearTimeout(temporizador.current);
    };
  }, [colocar, mostrar]);

  const alBajarPulgar = (eje: "x" | "y") => (e: React.PointerEvent<HTMLElement>) => {
    const el = caja.current;
    if (!el || e.button > 0) return;
    e.preventDefault();
    e.stopPropagation();
    arrastre.current = {
      eje,
      p: eje === "x" ? e.clientX : e.clientY,
      s: eje === "x" ? el.scrollLeft : el.scrollTop,
    };
    e.currentTarget.parentElement?.setAttribute("data-arrastrando", "");
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const alMoverPulgar = (e: React.PointerEvent<HTMLElement>) => {
    const a = arrastre.current;
    const el = caja.current;
    const barra = e.currentTarget.parentElement;
    if (!a || !el || !barra) return;
    if (a.eje === "x") {
      const tramo = barra.clientWidth - e.currentTarget.offsetWidth;
      el.scrollLeft =
        a.s + ((e.clientX - a.p) * (el.scrollWidth - el.clientWidth)) / Math.max(1, tramo);
    } else {
      const tramo = barra.clientHeight - e.currentTarget.offsetHeight;
      el.scrollTop =
        a.s + ((e.clientY - a.p) * (el.scrollHeight - el.clientHeight)) / Math.max(1, tramo);
    }
  };
  const alSoltarPulgar = (e: React.PointerEvent<HTMLElement>) => {
    arrastre.current = null;
    e.currentTarget.parentElement?.removeAttribute("data-arrastrando");
    mostrar();
  };
  const pulgar = (eje: "x" | "y") => (
    <i
      onPointerDown={alBajarPulgar(eje)}
      onPointerMove={alMoverPulgar}
      onPointerUp={alSoltarPulgar}
      onPointerCancel={alSoltarPulgar}
    />
  );

  return (
    <div
      ref={envoltura}
      className={["qx-dslw", llenar ? "qx-dslw-llena" : null, className].filter(Boolean).join(" ")}
      style={{ ["--qx-fija" as string]: `${fija}px`, ...style }}
    >
      <div
        ref={caja}
        className={["qx-dsl", claseInterior].filter(Boolean).join(" ")}
        data-desplazable=""
        data-fija={fija || undefined}
        data-fija-arriba={fijaArriba || undefined}
        style={altoMaximo ? { maxHeight: altoMaximo } : undefined}
        {...datos}
        {...resto}
      >
        {children}
      </div>
      <span ref={barraX} className="qx-dslb" data-eje="x" aria-hidden="true" hidden>
        {pulgar("x")}
      </span>
      <span ref={barraY} className="qx-dslb" data-eje="y" aria-hidden="true" hidden>
        {pulgar("y")}
      </span>
    </div>
  );
});

"use client";

/**
 * Recuadro de alto fijo que se desplaza por dentro (n2; Ángel, 8 dic: «mejor pusieras un scroll a
 * cada card de pendientes… no quiero tener que picar un link»). Lo usan los pendientes de la tarjeta
 * del pase (la lista COMPLETA) y «Lo último» en el iPad y la computadora.
 *
 *  - Se ven `filas` renglones enteros y un asomo (42 %) del siguiente, para que se note que hay más.
 *    El alto se mide de los renglones reales antes de pintar (sin brinco); en el servidor va una
 *    estimación con `altoFila`.
 *  - Difuminado abajo cuando hay más y arriba cuando ya se bajó (`data-mas-abajo`,
 *    `data-mas-arriba`, en globals.css).
 *  - `overscroll-behavior: contain`: al llegar al final no arrastra la tarjeta ni la página, y el
 *    gesto horizontal de cambiar de paciente sigue siendo del carril.
 *  - `llenar` (la tarjeta del teléfono): esos renglones son el MÍNIMO; si a la tarjeta le sobra
 *    alto, el recuadro crece hasta ocuparlo (sin hueco en blanco bajo la lista) y sigue
 *    desplazándose por dentro.
 *  - Con teclado: si no tiene nada enfocable dentro («Lo último»), el recuadro mismo se enfoca y se
 *    desplaza con las flechas; con botones dentro (pendientes), Tab los recorre y el navegador
 *    trae cada uno a la vista.
 */
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { clases } from "@/componentes/ui";

export function CajaDesplaza({
  filas,
  total,
  altoFila,
  etiqueta,
  enfocable = false,
  llenar = false,
  className,
  children,
  ...datos
}: {
  filas: number;
  /** Cuántos renglones hay (para volver a medir cuando cambian). */
  total: number;
  /** Alto aproximado de un renglón en px (solo la estimación del servidor). */
  altoFila: number;
  etiqueta: string;
  /** Sin nada enfocable dentro: el recuadro entra en el orden del Tab cuando desplaza. */
  enfocable?: boolean;
  /** Los `filas` son el mínimo y crece hasta llenar el alto libre del padre (flex en columna). */
  llenar?: boolean;
  className?: string;
  children: ReactNode;
} & { [dato: `data-${string}`]: string | undefined }) {
  const ref = useRef<HTMLDivElement>(null);
  const desplaza = total > filas;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const marcar = () => {
      const abajo = el.scrollTop + el.clientHeight < el.scrollHeight - 2;
      const arriba = el.scrollTop > 2;
      el.toggleAttribute("data-mas-abajo", abajo);
      el.toggleAttribute("data-mas-arriba", arriba);
    };
    const medir = () => {
      const hijos = [...el.children] as HTMLElement[];
      if (hijos.length > filas) {
        let alto = 0;
        for (let i = 0; i < filas; i++) alto += hijos[i].offsetHeight;
        alto += Math.round(hijos[filas].offsetHeight * 0.42);
        el.style[llenar ? "minHeight" : "maxHeight"] = `${alto}px`;
      } else el.style[llenar ? "minHeight" : "maxHeight"] = "";
      marcar();
    };
    medir();
    el.addEventListener("scroll", marcar, { passive: true });
    // Un renglón que cambia de alto (letra más grande, ancho distinto) vuelve a medir.
    const o = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(medir);
    o?.observe(el);
    for (const h of el.children) o?.observe(h);
    return () => {
      el.removeEventListener("scroll", marcar);
      o?.disconnect();
    };
  }, [filas, total, llenar]);

  return (
    <div
      ref={ref}
      role={enfocable && desplaza ? "region" : undefined}
      aria-label={desplaza ? etiqueta : undefined}
      tabIndex={enfocable && desplaza ? 0 : undefined}
      data-caja-desplaza=""
      style={
        desplaza
          ? { [llenar ? "minHeight" : "maxHeight"]: `${Math.round(altoFila * (filas + 0.42))}px` }
          : undefined
      }
      className={clases("caja-desplaza", llenar && desplaza && "grow basis-0", className)}
      {...datos}
    >
      {children}
    </div>
  );
}

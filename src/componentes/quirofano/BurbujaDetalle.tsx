"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Hoja, Icono } from "@/componentes/ui";

export interface PropsBurbujaDetalle {
  abierto: boolean;
  /** Elemento tocado (tarjeta o renglón). */
  ancla: HTMLElement | null;
  titulo: string;
  subtitulo?: ReactNode;
  children: ReactNode;
  pie?: ReactNode;
  alCerrar: () => void;
  /** En pantallas pequeñas el detalle es una hoja que sube desde abajo. */
  telefono: boolean;
}

const MARGEN = 12;

/**
 * Detalle al tocar (quirofano-servicio.md §5; Ángel, 10-dic): NO se cierra al desplazar la página,
 * la cola o la semana; sigue a su elemento y, si este sale de la vista, se queda en el borde
 * visible más cercano. Se cierra al tocar fuera, con su botón o con Esc. En teléfono es una hoja.
 */
export function BurbujaDetalle({
  abierto,
  ancla,
  titulo,
  subtitulo,
  children,
  pie,
  alCerrar,
  telefono,
}: PropsBurbujaDetalle) {
  const panel = useRef<HTMLDivElement>(null);
  const lado = useRef<"der" | "izq" | "abajo" | null>(null);
  const cerrar = useRef(alCerrar);
  useEffect(() => {
    cerrar.current = alCerrar;
  }, [alCerrar]);

  const colocar = useCallback(() => {
    const p = panel.current;
    if (!p || !ancla) return;
    if (!ancla.isConnected) {
      cerrar.current();
      return;
    }
    const r = ancla.getBoundingClientRect();
    const VW = document.documentElement.clientWidth;
    const VH = window.innerHeight;
    // Zona donde el ancla se ve: la ventana recortada por la caja que se desplaza que la contiene.
    let cT = MARGEN;
    let cB = VH - MARGEN;
    let cL = 0;
    let cR = VW;
    // Límites del detalle: no sube sobre lo que está arriba de esa caja (la barra con el título, la
    // franja del día) ni sobre su renglón fijo (salas o días), ni cubre su columna fija (turnos).
    // Encima de ellos dejaba texto asomando bajo su borde, encimado con el suyo (CI, 16-dic: la
    // cirugía de las 14:00, abajo en la ventana, abría su detalle sobre «Mi servicio»).
    let tope = MARGEN;
    let izquierda = MARGEN;
    const caja = ancla.closest<HTMLElement>("[data-desplazable]");
    if (caja) {
      const b = caja.getBoundingClientRect();
      cT = Math.max(cT, b.top);
      cB = Math.min(cB, b.bottom);
      cL = Math.max(cL, b.left);
      cR = Math.min(cR, b.right);
      tope = Math.max(MARGEN, b.top + Number(caja.dataset.fijaArriba ?? 0));
      // Sin columna fija (la cola del cajón), el detalle sí puede ir a su izquierda.
      const fija = Number(caja.dataset.fija ?? 0);
      if (fija) izquierda = Math.max(MARGEN, b.left + fija);
    }
    // Cabe entero bajo su tope (si la ventana es baja, se desplaza por dentro).
    p.style.maxHeight = `min(72vh, 640px, ${Math.max(160, Math.round(VH - MARGEN - tope))}px)`;
    const w = p.offsetWidth;
    const h = p.offsetHeight;
    const cl = (v: number, a: number, b: number) => Math.max(a, Math.min(v, b));
    const aT = cl(r.top, cT, cB - 24);
    const aB = cl(r.bottom, cT + 24, cB);
    const aL = cl(r.left, cL, cR - 24);
    const aR = cl(r.right, cL + 24, cR);
    if (!lado.current)
      lado.current =
        aR + 10 + w <= VW - MARGEN ? "der" : aL - 10 - w >= izquierda ? "izq" : "abajo";
    let x: number;
    let y: number;
    if (lado.current === "der") {
      x = aR + 10;
      y = aT - 8;
    } else if (lado.current === "izq") {
      x = aL - 10 - w;
      y = aT - 8;
    } else {
      x = cl(aL, izquierda, VW - w - MARGEN);
      y = aB + 8;
      if (y + h > VH - MARGEN && aT - 8 - h >= tope) y = aT - 8 - h;
    }
    x = cl(x, MARGEN, VW - w - MARGEN);
    y = cl(y, tope, Math.max(tope, VH - h - MARGEN));
    p.style.left = `${Math.round(x)}px`;
    p.style.top = `${Math.round(y)}px`;
  }, [ancla]);

  useLayoutEffect(() => {
    lado.current = null;
    if (abierto && !telefono) colocar();
  }, [abierto, telefono, colocar, ancla]);

  useEffect(() => {
    if (!abierto || telefono) return;
    let cuadro = 0;
    const seguir = (e?: Event) => {
      // Desplazar DENTRO del detalle no lo mueve.
      if (e && panel.current && e.target instanceof Node && panel.current.contains(e.target))
        return;
      cancelAnimationFrame(cuadro);
      cuadro = requestAnimationFrame(colocar);
    };
    const fuera = (e: PointerEvent) => {
      const t = e.target as Node;
      if (panel.current?.contains(t) || ancla?.contains(t)) return;
      // Una burbuja de icono o una hoja encima no cuentan como «fuera».
      if (t instanceof Element && t.closest("[data-burbuja], dialog")) return;
      cerrar.current();
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) cerrar.current();
    };
    window.addEventListener("scroll", seguir, { capture: true, passive: true });
    window.addEventListener("resize", seguir);
    document.addEventListener("pointerdown", fuera, { capture: true });
    document.addEventListener("keydown", tecla);
    const obs =
      typeof ResizeObserver !== "undefined" && panel.current
        ? new ResizeObserver(() => seguir())
        : null;
    if (panel.current) obs?.observe(panel.current);
    return () => {
      cancelAnimationFrame(cuadro);
      window.removeEventListener("scroll", seguir, { capture: true });
      window.removeEventListener("resize", seguir);
      document.removeEventListener("pointerdown", fuera, { capture: true });
      document.removeEventListener("keydown", tecla);
      obs?.disconnect();
    };
  }, [abierto, telefono, colocar, ancla]);

  useEffect(() => {
    if (abierto && !telefono)
      panel.current
        ?.querySelector<HTMLElement>("[data-cerrar-detalle]")
        ?.focus({ preventScroll: true });
  }, [abierto, telefono, ancla]);

  if (telefono)
    return (
      <Hoja
        abierto={abierto}
        alCerrar={alCerrar}
        titulo={titulo}
        descripcion={subtitulo}
        acciones={pie}
        detentes={["media", "completa"]}
      >
        <div className="qx" data-detalle="">
          {children}
        </div>
      </Hoja>
    );
  if (!abierto || typeof document === "undefined") return null;
  return createPortal(
    <div ref={panel} className="qx qx-pop" role="dialog" aria-label={titulo} data-detalle="">
      <div className="qx-pop-h">
        <div>
          <b>{titulo}</b>
          {subtitulo ? <small>{subtitulo}</small> : null}
        </div>
        <button
          type="button"
          className="qx-pop-x"
          aria-label="Cerrar"
          data-pista="Cerrar"
          data-cerrar-detalle=""
          onClick={alCerrar}
        >
          <Icono nombre="cruz" tamano={16} />
        </button>
      </div>
      <div className="qx-pop-b">{children}</div>
      {pie ? <div className="qx-pop-f">{pie}</div> : null}
    </div>,
    document.body,
  );
}

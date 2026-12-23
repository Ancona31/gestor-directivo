"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Boton, clases, type PropsBoton } from "@/componentes/ui";
import { textoFaltas } from "./faltas";
import "./formulario.css";

/**
 * La barra de un formulario de Quirófano (urgencia y solicitud).
 *
 *  - Escritorio y tableta: la de siempre, flotante, con la cuenta de lo que falta y «Guardar».
 *  - Teléfono (maqueta de celular, 23-dic): una sola, a todo lo ancho y al final del formulario; se
 *    pega abajo sin ser transparente y ocupa su lugar, así que nunca tapa un campo. Un solo botón
 *    que dice exactamente qué falta; al tocarlo así, lleva al primer campo pendiente.
 */
export function BarraFormulario({
  faltas,
  donde,
  children,
  etiqueta,
  etiquetaTelefono,
  variante,
  alGuardar,
  deshabilitado,
  cargando,
  textoCargando,
  datosBoton,
  aviso,
}: {
  /** Teléfono: lo que falta de lo que se ve (la urgencia pide primero al paciente). */
  faltas: readonly string[];
  /** El paso en que están, si no es el que se ve. */
  donde?: string;
  /** Escritorio: la cuenta de lo que falta. */
  children: ReactNode;
  etiqueta: string;
  etiquetaTelefono: string;
  variante?: PropsBoton["variante"];
  alGuardar: () => void;
  deshabilitado?: boolean;
  cargando?: boolean;
  textoCargando?: string;
  datosBoton?: Record<`data-${string}`, string>;
  /** Solo en el teléfono, arriba del botón (p. ej. el error al guardar). */
  aviso?: ReactNode;
}) {
  const falta = textoFaltas(faltas, donde);
  // Su alto cambia con lo que falta: lo que se enfoca se detiene justo encima (formulario.css).
  const barra = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = barra.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const raiz = document.documentElement;
    const ro = new ResizeObserver(() =>
      raiz.style.setProperty("--alto-bf", `${Math.ceil(el.offsetHeight)}px`),
    );
    ro.observe(el);
    return () => {
      ro.disconnect();
      raiz.style.removeProperty("--alto-bf");
    };
  }, []);
  return (
    <div
      ref={barra}
      className="bf vidrio fixed right-[calc(env(safe-area-inset-right)+0.625rem)] left-[calc(env(safe-area-inset-left)+0.625rem)] z-20 flex items-center gap-3 rounded-[1.25rem] px-4 py-2.5 md:bottom-4 md:left-[calc(var(--reserva-barra-lateral)+0.5rem)] lg:right-6"
      data-barra-formulario=""
    >
      {aviso ? <div className="md:hidden">{aviso}</div> : null}
      <span
        className="min-w-0 flex-1 text-pie text-texto-secundario max-md:hidden"
        aria-live="polite"
        data-faltan=""
      >
        {children}
      </span>
      <Boton
        variante={variante}
        onClick={alGuardar}
        disabled={deshabilitado}
        cargando={cargando}
        textoCargando={textoCargando}
        className={clases("bf-boton", falta && "bf-falta", faltas.length > 4 && "bf-largo")}
        {...datosBoton}
      >
        <span className="max-md:hidden">{etiqueta}</span>
        <span className="md:hidden" data-boton-telefono="">
          {falta ? <span className="sr-only">{etiquetaTelefono}. </span> : null}
          {falta || etiquetaTelefono}
        </span>
      </Boton>
    </div>
  );
}

/** Teléfono: lleva al primer campo pendiente (marcado con `aria-invalid` o `data-falta`). */
export function irALaPrimeraFalta(raiz: HTMLElement | null): boolean {
  if (!raiz || !window.matchMedia("(max-width: 767px)").matches) return false;
  requestAnimationFrame(() => {
    const campo = [
      ...raiz.querySelectorAll<HTMLElement>("[aria-invalid='true'], [data-falta]"),
    ].find((el) => el.getClientRects().length > 0);
    if (!campo) return;
    const quieto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    campo.scrollIntoView({ block: "center", behavior: quieto ? "auto" : "smooth" });
    if (campo.matches("input, select, textarea")) campo.focus({ preventScroll: true });
  });
  return true;
}

"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import type { DiaTira } from "./tipos";
import "./telefono.css";

export interface PropsTiraDias {
  /** Los siete días de la semana que se ve. */
  dias: DiaTira[];
  /** Los de la semana anterior y la siguiente (se asoman al deslizar). */
  anterior: DiaTira[];
  siguiente: DiaTira[];
  elegido: string;
  alElegir: (fecha: string) => void;
  /** Se deslizó una semana: −1 o +1. */
  alSemana: (paso: -1 | 1) => void;
}

/**
 * La tira de días: siete a la vista y se desliza por semanas. Al arrastrar una cirugía, quedarse sobre
 * un día lo abre (`data-ms-sobrevolar="dia|<fecha>"`, que escucha `useArrastreMs`).
 */
export function TiraDias({
  dias,
  anterior,
  siguiente,
  elegido,
  alElegir,
  alSemana,
}: PropsTiraDias) {
  const caja = useRef<HTMLDivElement>(null);
  const semana = dias[0]?.fecha ?? "";
  // La semana que se ve siempre va en medio.
  useLayoutEffect(() => {
    const el = caja.current;
    if (!el) return;
    const centrar = () => el.scrollTo({ left: el.clientWidth, behavior: "instant" });
    centrar();
    const ro = new ResizeObserver(centrar);
    ro.observe(el);
    return () => ro.disconnect();
  }, [semana]);
  const alSemanaRef = useRef(alSemana);
  useEffect(() => {
    alSemanaRef.current = alSemana;
  });
  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    let espera = 0;
    const alDeslizar = () => {
      window.clearTimeout(espera);
      espera = window.setTimeout(() => {
        const k = Math.round(el.scrollLeft / Math.max(1, el.clientWidth));
        if (k === 0) alSemanaRef.current(-1);
        else if (k === 2) alSemanaRef.current(1);
      }, 110);
    };
    el.addEventListener("scroll", alDeslizar, { passive: true });
    return () => {
      window.clearTimeout(espera);
      el.removeEventListener("scroll", alDeslizar);
    };
  }, [semana]);

  const pagina = (lista: DiaTira[], actual: boolean) => (
    <div
      key={lista[0]?.fecha}
      className="qt-tira-p"
      role={actual ? "group" : undefined}
      aria-label={actual ? "Día de la semana" : undefined}
      aria-hidden={actual ? undefined : true}
      inert={!actual}
      data-tira-actual={actual ? "" : undefined}
    >
      {lista.map((d) => (
        <button
          key={d.fecha}
          type="button"
          className="qt-tira-d"
          aria-pressed={d.fecha === elegido}
          aria-label={d.etiqueta}
          data-dia={actual ? d.fecha : undefined}
          data-hoy={d.hoy ? "" : undefined}
          data-pasado={d.pasado ? "" : undefined}
          data-ms-sobrevolar={actual && !d.pasado ? `dia|${d.fecha}` : undefined}
          data-ms-sobrevolar-texto={`Ir a ${d.nombre.toLowerCase()} ${d.numero}`}
          onClick={() => alElegir(d.fecha)}
        >
          <span>{d.nombre}</span>
          <b>{d.numero}</b>
          <em data-tono={d.tono ?? "gris"}>{d.nota ?? ""}</em>
        </button>
      ))}
    </div>
  );
  return (
    <div ref={caja} className="qt qt-tira" data-qt-tira="">
      {pagina(anterior, false)}
      {pagina(dias, true)}
      {pagina(siguiente, false)}
    </div>
  );
}

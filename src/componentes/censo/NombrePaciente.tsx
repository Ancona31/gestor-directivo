"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { clases } from "@/componentes/ui";
import { nombrePacienteCorto } from "@/lib/dominio/censo/nombre-paciente";

let lienzo: CanvasRenderingContext2D | null | undefined;

/** Ancho del texto en una línea con la tipografía de `el` (sin tocar el DOM). */
function anchoDelTexto(texto: string, el: HTMLElement): number | null {
  if (lienzo === undefined) lienzo = document.createElement("canvas").getContext("2d");
  if (!lienzo) return null;
  const cs = getComputedStyle(el);
  lienzo.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  const conEspaciado = lienzo as CanvasRenderingContext2D & { letterSpacing?: string };
  if ("letterSpacing" in conEspaciado) {
    conEspaciado.letterSpacing = cs.letterSpacing === "normal" ? "0px" : cs.letterSpacing;
  }
  return lienzo.measureText(texto).width;
}

/**
 * El nombre del paciente en una fila angosta (el jefe, 6 dic: en el celular el nombre se borraba
 * detrás de las insignias). Va en su propio renglón; si el completo no cabe a lo ancho de ese
 * renglón, se ve «Nombre PrimerApellido» (nombrePacienteCorto) y, si aun así no cabe, se corta
 * con elipsis al final. Lo demás del nombre sigue en el DOM, solo para el lector de pantalla, y
 * el completo queda en el título (puntero).
 *
 * Mide contra el ancho del contenedor, no el propio: al mostrar el corto el elemento se encoge y
 * nunca volvería al completo al ensancharse la pantalla. Sin medir (servidor, primer pintado)
 * sale el completo con elipsis, que nunca es peor que antes.
 */
export function NombrePaciente({ nombre, className }: { nombre: string; className?: string }) {
  const limpio = nombre.trim().replace(/\s+/g, " ");
  const corto = nombrePacienteCorto(limpio);
  // Solo si el corto es el principio del nombre («Apellidos, Nombres» no se acorta: se corta).
  const resto =
    corto && corto.length < limpio.length && limpio.startsWith(corto)
      ? limpio.slice(corto.length)
      : "";
  const caja = useRef<HTMLSpanElement>(null);
  const [usarCorto, setUsarCorto] = useState(false);

  useLayoutEffect(() => {
    const el = caja.current;
    const contenedor = el?.parentElement;
    if (!el || !contenedor || !resto) {
      setUsarCorto(false);
      return;
    }
    const medir = () => {
      const completo = anchoDelTexto(limpio, el);
      const disponible = contenedor.getBoundingClientRect().width;
      // Medio píxel de holgura por el redondeo subpíxel de Safari.
      setUsarCorto(completo !== null && disponible > 0 && completo > disponible + 0.5);
    };
    medir();
    void document.fonts?.ready.then(medir);
    if (typeof ResizeObserver === "undefined") return;
    const observador = new ResizeObserver(medir);
    observador.observe(contenedor);
    return () => observador.disconnect();
  }, [limpio, resto]);

  return (
    <span
      ref={caja}
      data-nombre-paciente=""
      data-nombre-corto={usarCorto ? "" : undefined}
      title={limpio}
      className={clases("block max-w-full min-w-0 truncate", className)}
    >
      {resto ? (
        <>
          {corto}
          <span data-resto-nombre="" className={usarCorto ? "sr-only" : undefined}>
            {resto}
          </span>
        </>
      ) : (
        limpio
      )}
    </span>
  );
}

"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { clases } from "@/componentes/ui";
import {
  formaDelNombre,
  nombrePacienteCorto,
  type FormaDelNombre,
} from "@/lib/dominio/censo/nombre-paciente";

/** Ancho disponible: la caja de contenido del contenedor (sin relleno ni borde), con decimales. */
function anchoDisponible(contenedor: HTMLElement): number {
  const cs = getComputedStyle(contenedor);
  const px = (v: string) => Number.parseFloat(v) || 0;
  return (
    contenedor.getBoundingClientRect().width -
    px(cs.paddingLeft) -
    px(cs.paddingRight) -
    px(cs.borderLeftWidth) -
    px(cs.borderRightWidth)
  );
}

/**
 * Lo que mide en una sola línea, con la maquetación real del navegador, el nombre completo y el
 * corto: el mismo elemento, por un instante a lo ancho de su contenido (sin elipsis ni límite) y
 * con el resto del nombre a la vista o no. Todo ocurre dentro de la misma tarea y se deja como
 * estaba antes de pintar: no parpadea ni deja copias en el DOM. Mide con la tipografía, el
 * tamaño y el espaciado que de verdad se pintan (a diferencia de un `canvas`, que no siempre
 * resuelve la misma fuente que la página).
 */
function medirFormas(el: HTMLElement, resto: HTMLElement | null) {
  const estilo = el.style.cssText;
  const claseResto = resto?.className ?? "";
  try {
    el.style.cssText =
      `${estilo};display:block;flex:none;width:max-content;max-width:none;min-width:0;` +
      "white-space:nowrap;overflow:visible;text-overflow:clip;-webkit-line-clamp:none";
    if (resto) resto.className = "";
    const completo = el.getBoundingClientRect().width;
    if (resto) resto.className = "sr-only";
    const corto = resto ? el.getBoundingClientRect().width : completo;
    return { completo, corto };
  } finally {
    el.style.cssText = estilo;
    if (resto) resto.className = claseResto;
  }
}

/**
 * El nombre del paciente en una fila angosta (el jefe, 6 dic: en el celular el nombre se borraba
 * detrás de las insignias). Va en su propio renglón: completo si cabe; si no, «Nombre
 * PrimerApellido» (nombrePacienteCorto); si tampoco cabe en un renglón (fuentes más anchas, como
 * las de Linux en el WebKit del CI), ese corto en dos renglones partido por palabras. Solo lo que
 * ni así cabe se corta con elipsis. Lo demás del nombre sigue en el DOM, solo para el lector de
 * pantalla, y el completo queda en el título (puntero). Ver `formaDelNombre`.
 *
 * Mide contra el ancho del contenedor, no el propio: al mostrar el corto el elemento se encoge y
 * nunca volvería al completo al ensancharse la pantalla. Vuelve a medir al cambiar el nombre, el
 * ancho del contenedor (ResizeObserver) o al terminar de cargar fuentes. Sin medir (servidor,
 * primer pintado) sale el completo con elipsis, que nunca es peor que antes; ya medido lleva
 * `data-nombre-medido`.
 */
export function NombrePaciente({ nombre, className }: { nombre: string; className?: string }) {
  const limpio = nombre.trim().replace(/\s+/g, " ");
  const corto = nombrePacienteCorto(limpio);
  // Solo si el corto es el principio del nombre («Apellidos, Nombres» no se acorta: se parte).
  const resto =
    corto && corto.length < limpio.length && limpio.startsWith(corto)
      ? limpio.slice(corto.length)
      : "";
  const caja = useRef<HTMLSpanElement>(null);
  const [forma, setForma] = useState<FormaDelNombre>("completo");
  const [medido, setMedido] = useState(false);

  useLayoutEffect(() => {
    const el = caja.current;
    const contenedor = el?.parentElement;
    if (!el || !contenedor) return;
    let vivo = true;
    const medir = () => {
      if (!vivo || !el.isConnected) return;
      const disponible = anchoDisponible(contenedor);
      // Oculto (display: none, pestaña sin pintar): no hay medida; se repite al aparecer.
      if (!(disponible > 0)) return;
      const restoEl = el.querySelector<HTMLElement>("[data-resto-nombre]");
      setForma(formaDelNombre({ ...medirFormas(el, restoEl), disponible }));
      setMedido(true);
    };
    medir();
    const fuentes = typeof document !== "undefined" ? document.fonts : undefined;
    void fuentes?.ready.then(medir);
    fuentes?.addEventListener?.("loadingdone", medir);
    const observador = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(medir);
    observador?.observe(contenedor);
    return () => {
      vivo = false;
      fuentes?.removeEventListener?.("loadingdone", medir);
      observador?.disconnect();
    };
  }, [limpio, resto]);

  const conCorto = forma !== "completo" && !!resto;
  return (
    <span
      ref={caja}
      data-nombre-paciente=""
      data-nombre-forma={forma}
      data-nombre-medido={medido ? "" : undefined}
      data-nombre-corto={conCorto ? "" : undefined}
      title={limpio}
      className={clases(
        "max-w-full min-w-0",
        forma === "dos-renglones" ? "line-clamp-2 break-words" : "block truncate",
        className,
      )}
    >
      {resto ? (
        <>
          {corto}
          <span data-resto-nombre="" className={conCorto ? "sr-only" : undefined}>
            {resto}
          </span>
        </>
      ) : (
        limpio
      )}
    </span>
  );
}

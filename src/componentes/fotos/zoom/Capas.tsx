"use client";

import { useLayoutEffect, useRef, type ComponentProps } from "react";
import { clases } from "@/componentes/ui";
import type { ControlBajar } from "./bajar";
import type { ControlZoom } from "./control";

type PropsDiv = Omit<ComponentProps<"div">, "ref">;

/** La caja que recibe los gestos y recorta la foto. Lo que lleve `data-sin-zoom` queda fuera. */
export function VistaZoom({ zoom, className, ...resto }: PropsDiv & { zoom?: ControlZoom }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => zoom?.montarVista(ref.current!), [zoom]);
  return (
    <div
      ref={ref}
      {...resto}
      className={clases(
        // Ningún gesto del navegador, y la mano cuando hay algo que mover.
        "relative touch-none overflow-hidden select-none data-ampliada:cursor-grab data-ampliada:active:cursor-grabbing",
        className,
      )}
    />
  );
}

/**
 * Lo que se amplía, con la foto dentro: ocupa toda la vista (comparten origen). Sin `zoom` es una
 * capa cualquiera (las fotos vecinas del visor).
 */
export function LienzoZoom({ zoom, ...resto }: PropsDiv & { zoom?: ControlZoom }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => zoom?.montarLienzo(ref.current!), [zoom]);
  return <div ref={ref} {...resto} />;
}

/** La capa que baja con el dedo para cerrar la foto (`ControlBajar`). */
export function CapaQueBaja({ bajar, ...resto }: PropsDiv & { bajar: ControlBajar }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => bajar.montar(ref.current!), [bajar]);
  return <div ref={ref} {...resto} />;
}

"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { clases, Icono } from "@/componentes/ui";
import { toqueDirecto } from "@/componentes/ui/toque-directo";
import { ZOOM_MAXIMO } from "@/lib/dominio/zoom";
import type { ControlZoom } from "./control";

const CIEN = () => 100;

/** Lo que mueven los botones: el zoom de una foto o el del lector de PDF. */
export type ZoomConBotones = Pick<ControlZoom, "suscribir" | "porcentaje" | "paso" | "a">;

/** «− 100 % +»: un escalón menos, regresar a 100 % y un escalón más. */
export function ControlesZoom({
  zoom,
  oscuro = false,
  className,
}: {
  zoom: ZoomConBotones;
  /** Sobre la capa negra de las fotos. */
  oscuro?: boolean;
  className?: string;
}) {
  const porcentaje = useSyncExternalStore(zoom.suscribir, zoom.porcentaje, CIEN);
  // Para lectores de pantalla: solo donde se detiene, no cada cuadro del pellizco.
  const [dicho, setDicho] = useState("");
  const [antes, setAntes] = useState(porcentaje);
  useEffect(() => {
    if (porcentaje === antes) return;
    const t = window.setTimeout(() => {
      setAntes(porcentaje);
      setDicho(`${porcentaje} %`);
    }, 500);
    return () => window.clearTimeout(t);
  }, [porcentaje, antes]);
  const boton =
    "inline-flex h-11 w-12 items-center justify-center rounded-full transition-transform duration-100 active:scale-92 aria-disabled:opacity-30 motion-reduce:transition-none";
  const tope = { menos: porcentaje <= 100, mas: porcentaje >= ZOOM_MAXIMO * 100 };
  return (
    <div
      role="group"
      aria-label="Zoom"
      data-controles-zoom=""
      className={clases(
        "inline-flex shrink-0 items-center rounded-full",
        oscuro ? "bg-white/16 text-white" : "bg-relleno text-texto",
        className,
      )}
    >
      <button
        type="button"
        aria-label="Alejar"
        // aria-disabled y no disabled: en el tope el foco se queda y las teclas siguen sirviendo.
        aria-disabled={tope.menos || undefined}
        {...toqueDirecto(() => !tope.menos && zoom.paso(-1))}
        className={boton}
      >
        <Icono nombre="menos" tamano={18} grosor={2.4} />
      </button>
      <button
        type="button"
        aria-label="Regresar a 100 %"
        {...toqueDirecto(() => zoom.a(1))}
        data-porcentaje-zoom=""
        className="inline-flex h-11 w-14 items-center justify-center text-subencabezado font-semibold tabular-nums"
      >
        {porcentaje} %
      </button>
      <button
        type="button"
        aria-label="Acercar"
        aria-disabled={tope.mas || undefined}
        {...toqueDirecto(() => !tope.mas && zoom.paso(1))}
        className={boton}
      >
        <Icono nombre="mas" tamano={18} grosor={2.4} />
      </button>
      <span className="sr-only" aria-live="polite">
        {dicho}
      </span>
    </div>
  );
}

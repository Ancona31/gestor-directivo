"use client";

import { useLayoutEffect, useState } from "react";
import { ControlBajar } from "./bajar";
import { ControlZoom, type OpcionesZoom } from "./control";

/**
 * Monta la pieza de zoom. `clave` es lo que se ve: al cambiar, regresa a 100 %.
 *
 *   const zoom = useZoom(foto.id);
 *   <VistaZoom zoom={zoom}>
 *     <LienzoZoom zoom={zoom} className="absolute inset-0"><img … /></LienzoZoom>
 *   </VistaZoom>
 *   <ControlesZoom zoom={zoom} />
 */
export function useZoom(clave: string | null, opciones: OpcionesZoom = {}): ControlZoom {
  const [control] = useState(() => new ControlZoom());
  useLayoutEffect(() => {
    control.atender(opciones);
  });
  useLayoutEffect(() => control.reiniciar(), [control, clave]);
  return control;
}

/** Bajar la foto para cerrarla (sin ampliar): sus gestos se le pasan a `useZoom`. */
export function useBajar(alCerrar: () => void): ControlBajar {
  const [control] = useState(() => new ControlBajar());
  useLayoutEffect(() => {
    control.alCerrar(alCerrar);
  });
  return control;
}

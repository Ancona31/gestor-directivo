"use client";

import { useCallback } from "react";
import { useDireccionPropia } from "@/componentes/navegacion/useDireccionPropia";

/**
 * Dónde está dentro de su página, en la dirección (`?ver=`, `?solicitud=`): el botón de regresar del
 * teléfono vuelve a la lista en vez de sacarlo de la app. Sin ir al servidor.
 */
export function useIr() {
  const { poner, consulta } = useDireccionPropia();
  const ir = useCallback(
    (donde: { ver?: string; solicitud?: string }, reemplazar = false) => {
      const q = new URLSearchParams(donde).toString();
      poner(`${window.location.pathname}${q ? `?${q}` : ""}`, { nueva: !reemplazar });
    },
    [poner],
  );
  return { ir, consulta };
}

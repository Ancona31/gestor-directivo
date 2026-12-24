"use client";

import { useEffect, useState } from "react";

/** El <dialog> modal de más arriba que no se está cerrando: fuera de él nada se puede tocar. */
function dialogoDeArriba(): Element | null {
  const abiertos = document.querySelectorAll("dialog[open]:not([data-cerrando]):not([inert])");
  return abiertos[abiertos.length - 1] ?? null;
}

/**
 * Dónde pintar un aviso de toda la app para que se vea y se pueda tocar: dentro de la hoja que esté
 * abierta (sin cerrarla) o en la página. null mientras no `hay` nada que pintar.
 */
export function useLugarArriba(hay: boolean): Element | null {
  const [lugar, setLugar] = useState<Element | null>(null);
  useEffect(() => {
    if (!hay) return;
    const buscar = () => setLugar(dialogoDeArriba() ?? document.body);
    buscar();
    const observador = new MutationObserver(buscar);
    observador.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["open", "inert", "data-cerrando"],
    });
    return () => observador.disconnect();
  }, [hay]);
  return hay ? lugar : null;
}

"use client";

import { useEffect } from "react";

/**
 * Safari de iOS solo aplica :active si la página escucha touchstart. Con esto,
 * filas y botones se resaltan en el instante del toque, no al soltar.
 */
export function ActivadorToque() {
  useEffect(() => {
    const nada = () => {};
    document.addEventListener("touchstart", nada, { passive: true });
    return () => document.removeEventListener("touchstart", nada);
  }, []);
  return null;
}

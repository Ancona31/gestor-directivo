"use client";

import { useSyncExternalStore } from "react";

/**
 * Lee una media query (prefijo `use` obligatorio por las reglas de hooks) sin `setState` en efectos. En el servidor (y durante la
 * hidratación) devuelve `null`: "todavía no se sabe", para no adivinar el
 * ancho y luego corregirlo con un salto.
 */
export function useConsultaMedia(consulta: string): boolean | null {
  return useSyncExternalStore(
    (avisar) => {
      const mq = window.matchMedia(consulta);
      mq.addEventListener("change", avisar);
      return () => mq.removeEventListener("change", avisar);
    },
    () => window.matchMedia(consulta).matches,
    () => null,
  );
}

export const CONSULTA_MOVIL = "(max-width: 640px)";
export const CONSULTA_SIN_MOVIMIENTO = "(prefers-reduced-motion: reduce)";

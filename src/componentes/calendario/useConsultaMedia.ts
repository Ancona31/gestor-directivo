"use client";

import { useSyncExternalStore } from "react";

import { hoyMerida } from "./zona";

/**
 * Lee una media query sin `setState` en efectos (el prefijo `use` lo exigen
 * las reglas de hooks). En el servidor y durante la hidratación devuelve
 * `null`: "todavía no se sabe", para no adivinar el ancho y luego corregirlo
 * con un salto.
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

function suscribirMinuto(avisar: () => void) {
  const id = window.setInterval(avisar, 60_000);
  return () => window.clearInterval(id);
}

/**
 * Hoy en Mérida ("AAAA-MM-DD"), del reloj del dispositivo pero en la zona de
 * Mérida; se revisa cada minuto para cambiar a medianoche. Con `hoyFijo`
 * devuelve ese. En el servidor, `null` (no se lee el reloj al prerenderizar).
 * Calendario y rejilla lo comparten para que su "hoy" sea siempre el mismo.
 */
export function useHoyMerida(hoyFijo?: string): string | null {
  return useSyncExternalStore(
    suscribirMinuto,
    () => hoyFijo ?? hoyMerida(new Date()),
    () => hoyFijo ?? null,
  );
}

export const CONSULTA_MOVIL = "(max-width: 640px)";
export const CONSULTA_SIN_MOVIMIENTO = "(prefers-reduced-motion: reduce)";

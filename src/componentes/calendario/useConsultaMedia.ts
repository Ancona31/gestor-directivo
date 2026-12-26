"use client";

import { useSyncExternalStore } from "react";

import { useReloj, type Reloj } from "@/componentes/RelojDelHospital";
import { ZONA_HORARIA } from "@/lib/dominio/fechas";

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

/**
 * El reloj del hospital para el calendario: la hora del servidor, la zona de la
 * unidad y su día de hoy, que cambia solo a la medianoche. Con `hoyFijo`, ese
 * día. Calendario y rejilla lo comparten para que su "hoy" sea siempre el mismo.
 * Van dentro de `ProveedorReloj`.
 */
export function useRelojDelCalendario(hoyFijo?: string): Reloj & { zona: string } {
  const { ahora, zona, hoy } = useReloj();
  // Solo falta la zona en producción, y `useReloj` ya lo dejó en la consola.
  return { ahora, zona: zona ?? ZONA_HORARIA, hoy: hoyFijo ?? hoy };
}

export const CONSULTA_MOVIL = "(max-width: 640px)";
export const CONSULTA_SIN_MOVIMIENTO = "(prefers-reduced-motion: reduce)";

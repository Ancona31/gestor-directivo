"use client";

import { useSyncExternalStore } from "react";

/**
 * La tarjeta del paciente abierta ahora (su <dialog> modal), para lo que flota sobre la pantalla:
 * la pastilla «Volver» del pase y la barra «Sigue». Con la tarjeta abierta, todo lo de atrás queda
 * inerte; lo que debe poder tocarse se pinta dentro de ella. Solo la tarjeta lo anuncia (al
 * abrirse y al empezar a salir), así que no hace falta vigilar el DOM.
 */
let actual: HTMLDialogElement | null = null;
const oyentes = new Set<() => void>();

export function anunciarTarjeta(d: HTMLDialogElement | null) {
  if (actual === d) return;
  actual = d;
  for (const o of oyentes) o();
}

/** Deja de anunciarla solo si sigue siendo la anunciada (otra pudo abrirse después). */
export function retirarTarjeta(d: HTMLDialogElement | null) {
  if (d && actual === d) anunciarTarjeta(null);
}

export function suscribirTarjeta(oyente: () => void): () => void {
  oyentes.add(oyente);
  return () => {
    oyentes.delete(oyente);
  };
}

export function tarjetaAbierta(): HTMLDialogElement | null {
  return actual?.isConnected ? actual : null;
}

/** La tarjeta abierta (o null), al día con cada apertura y cierre. */
export function useTarjetaAbierta(): HTMLDialogElement | null {
  return useSyncExternalStore(suscribirTarjeta, tarjetaAbierta, () => null);
}

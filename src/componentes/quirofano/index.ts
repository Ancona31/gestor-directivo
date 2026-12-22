"use client";

import { useSyncExternalStore } from "react";

/** Pantallas pequeñas (≤ 760 px). La usan los tableros de Jefatura. */
export const CONSULTA_TELEFONO = "(max-width: 760px)";

function suscribir(cb: () => void) {
  const m = window.matchMedia(CONSULTA_TELEFONO);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
}

/** ¿Pantalla pequeña? (en el servidor, no). */
export function useEsTelefono(): boolean {
  return useSyncExternalStore(
    suscribir,
    () => window.matchMedia(CONSULTA_TELEFONO).matches,
    () => false,
  );
}

"use client";

import { useState, useSyncExternalStore } from "react";

/**
 * ¿Hay un dedo en la pantalla? El pase se pone al día solo y al momento; si la franja «Sigue»
 * crece mientras alguien toca, lo de abajo se movería bajo el dedo. Mientras lo haya, la franja se
 * queda como estaba (`useQuietoBajoElDedo`).
 */
/** Tras soltar, el toque todavía se entrega (`click`) un instante después. */
const TRAS_SOLTAR_MS = 300;

let tocando = false;
let reloj: ReturnType<typeof setTimeout> | undefined;
const oyentes = new Set<() => void>();

function poner(v: boolean) {
  if (tocando === v) return;
  tocando = v;
  oyentes.forEach((f) => f());
}
const tocar = (e: TouchEvent) => {
  clearTimeout(reloj);
  poner(true);
  // Si lo que se tocó sale de la pantalla antes de soltar, el final del toque le llega solo a él.
  const tocado = e.target;
  const fin = (x: Event) => {
    soltar(x as TouchEvent);
    if ((x as TouchEvent).targetTouches.length > 0) return;
    tocado?.removeEventListener("touchend", fin);
    tocado?.removeEventListener("touchcancel", fin);
  };
  tocado?.addEventListener("touchend", fin, { passive: true });
  tocado?.addEventListener("touchcancel", fin, { passive: true });
};
const soltar = (e: TouchEvent) => {
  if (e.touches.length > 0) return;
  clearTimeout(reloj);
  reloj = setTimeout(() => poner(false), TRAS_SOLTAR_MS);
};
export const hayDedo = () => tocando;
const opciones = { capture: true, passive: true } as const;

export function seguirElDedo(alCambiar: () => void) {
  if (oyentes.size === 0) {
    document.addEventListener("touchstart", tocar, opciones);
    document.addEventListener("touchend", soltar, opciones);
    document.addEventListener("touchcancel", soltar, opciones);
  }
  oyentes.add(alCambiar);
  return () => {
    oyentes.delete(alCambiar);
    if (oyentes.size > 0) return;
    document.removeEventListener("touchstart", tocar, opciones);
    document.removeEventListener("touchend", soltar, opciones);
    document.removeEventListener("touchcancel", soltar, opciones);
    clearTimeout(reloj);
    tocando = false;
  };
}

/** `valor` (texto plano), sin cambiar mientras haya un dedo en la pantalla. `de`: a quién pertenece. */
export function useQuietoBajoElDedo<T>(valor: T, de: string): T {
  const conDedo = useSyncExternalStore(seguirElDedo, hayDedo, () => false);
  const clave = `${de}|${JSON.stringify(valor)}`;
  const [visto, setVisto] = useState({ clave, de, valor });
  const detenido = conDedo && visto.de === de;
  if (!detenido && visto.clave !== clave) setVisto({ clave, de, valor });
  return detenido ? visto.valor : valor;
}

"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { Llave } from "@/lib/navegacion/llaves";
import { casilla } from "@/lib/navegacion/pestana";

/**
 * Preferencias de quien mira la mesa (panel fijo o plegado, Equilibrio abierto): en este navegador,
 * con try/catch (ventana privada o almacenamiento bloqueado) y una copia en memoria para que el
 * cambio se vea aunque no se pueda guardar.
 */
const memoria = new Map<string, string | null>();
const EVENTO = "mesa-preferencia";

function leer(clave: Llave): string | null {
  return memoria.has(clave) ? (memoria.get(clave) ?? null) : casilla(clave).leer();
}

function suscribir(cb: () => void) {
  window.addEventListener(EVENTO, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENTO, cb);
    window.removeEventListener("storage", cb);
  };
}

export function usePreferencia(clave: Llave): [string | null, (v: string) => void] {
  const valor = useSyncExternalStore(
    suscribir,
    () => leer(clave),
    () => null,
  );
  const poner = useCallback(
    (v: string) => {
      memoria.set(clave, v);
      // Sin almacenamiento: queda en memoria mientras la pestaña siga abierta.
      casilla(clave).poner(v);
      window.dispatchEvent(new Event(EVENTO));
    },
    [clave],
  );
  return [valor, poner];
}

export const PREF_PANEL = "gd_mesa_panel";
export const PREF_EQUILIBRIO = "gd_mesa_equilibrio";
export const PREF_PANEL_MS = "gd_mi_servicio_panel";

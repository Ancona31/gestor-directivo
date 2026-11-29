"use client";

import { useEffect } from "react";

/**
 * Registra el service worker mínimo (public/sw.js): hace instalable la app y
 * muestra una pantalla "sin conexión". No guarda datos ni respuestas de la API.
 * Solo en producción, para no estorbar la recarga en caliente al desarrollar.
 */
export function RegistroServicio() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      /* Sin service worker la app funciona igual; solo no es instalable. */
    });
  }, []);
  return null;
}

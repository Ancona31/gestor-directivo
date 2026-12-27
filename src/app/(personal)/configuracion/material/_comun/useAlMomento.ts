"use client";

import { useEffect, useRef } from "react";

/** Lo que hay en pantalla cuando llega una respuesta, no lo que había cuando se pidió. */
export function useAlMomento<T>(valor: T) {
  const ref = useRef(valor);
  useEffect(() => {
    ref.current = valor;
  });
  return ref;
}

"use client";

import { useEffect, useRef } from "react";

/** Avisa cuando la que llegó de «Programar» deja de estar tomada: se soltó, se programó o se tomó otra. */
export function useAlSoltarLlegada(
  llego: string | null,
  tomada: string | null,
  alSoltar: (() => void) | undefined,
) {
  const estuvo = useRef<string | null>(null);
  useEffect(() => {
    if (!llego) return;
    if (tomada?.toLowerCase() === llego.toLowerCase()) estuvo.current = llego;
    else if (estuvo.current === llego) {
      estuvo.current = null;
      alSoltar?.();
    }
  }, [llego, tomada, alSoltar]);
}

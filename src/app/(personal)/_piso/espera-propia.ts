"use client";

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { espera, RECIEN_PROPIO_MS, type Reloj } from "@/lib/dominio/pendientera/toque-propio";

const RELOJ: Reloj = {
  ahora: () => performance.now(),
  // El clic o la tecla que se atiende: así ningún botón tiene que pasarlo.
  toque: () => window.event?.timeStamp,
  alPintar: (f) => {
    // El primer cuadro es antes de pintar; el segundo, ya pintado.
    let cuadro = requestAnimationFrame(() => (cuadro = requestAnimationFrame(f)));
    return () => cancelAnimationFrame(cuadro);
  },
};

/** La regla, en `pendientera/toque-propio.ts`. */
export function useEspera(ms: number) {
  const [e] = useState(() => espera(ms, RELOJ));
  useEffect(() => e.quitar, [e]);
  return e;
}

/**
 * La hoja que abrió un toque no recibe el segundo: caería en lo que quedó bajo el dedo. Cuida toda la hoja donde está
 * `dentro`, una vez por apertura. Las teclas no apuntan a un lugar y sí cuentan.
 */
export function useSinSegundoToque(dentro: RefObject<HTMLElement | null>, abierta: boolean) {
  const recien = useEspera(RECIEN_PROPIO_MS);
  const contada = useRef(false);
  useLayoutEffect(() => {
    const hoja = dentro.current?.closest("dialog");
    if (!abierta || !hoja) {
      contada.current = false;
      return;
    }
    // Con «atrás» la hoja vuelve a verse, pero no la abrió un toque.
    if (!contada.current) recien.empezar();
    contada.current = true;
    const alTocar = (e: MouseEvent) => {
      const conTecla = e.type === "click" && !e.detail && !e.clientX && !e.clientY;
      if (conTecla || !recien.corre()) return;
      e.preventDefault();
      e.stopPropagation();
    };
    // `mousedown`: que tampoco lleve el foco al campo.
    const TOQUES = ["mousedown", "click"] as const;
    for (const t of TOQUES) hoja.addEventListener(t, alTocar, true);
    return () => {
      for (const t of TOQUES) hoja.removeEventListener(t, alTocar, true);
    };
  }, [dentro, abierta, recien]);
}

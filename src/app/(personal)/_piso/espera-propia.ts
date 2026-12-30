"use client";

import { useEffect, useState } from "react";
import { espera, type Reloj } from "@/lib/dominio/pendientera/toque-propio";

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

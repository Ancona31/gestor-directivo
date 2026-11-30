"use client";

import { useEffect, useLayoutEffect } from "react";
import { aplicarEfectos, medirEfectosUnaVez } from "@/lib/apariencia/efectos-cliente";

/**
 * Nivel de efectos del dispositivo (src/lib/apariencia/efectos.ts). El primer pintado lo
 * resolvió el guion del <head>; esto lo repone si React lo borró (remontaje en desarrollo) y
 * lanza la medición única, que solo guarda: su resultado se aplica la próxima vez que abra.
 */
export function AplicadorEfectos() {
  useLayoutEffect(() => {
    aplicarEfectos();
  }, []);
  useEffect(() => medirEfectosUnaVez(), []);
  return null;
}

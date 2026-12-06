"use client";

import { useEffect } from "react";
import { ocupar, type Ocupacion } from "./momento-seguro";

/**
 * Mientras `activo`, la app no se recarga sola por versión nueva (momento-seguro.ts). Para lo que
 * no se ve en el DOM: el lector de cartilla trabajando, una captura a medio procesar.
 */
// El nombre empieza con "use" porque así lo exigen las reglas de hooks de React.
export function useOcupacion(que: Ocupacion, activo: boolean) {
  useEffect(() => {
    if (!activo) return;
    return ocupar(que);
  }, [que, activo]);
}

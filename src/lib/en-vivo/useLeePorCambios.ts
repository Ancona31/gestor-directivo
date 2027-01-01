"use client";

import { useState } from "react";
import { esCursor } from "./cursor";
import { HUELLA_INCOMPLETA } from "./huella";

/**
 * ¿Esta pantalla lee por el registro de cambios? Lo dice la huella con que se pintó. Una lectura incompleta
 * (o sin huella) no dice por cuál de los dos caminos: sigue el que iba.
 */
export function useLeePorCambios(huella: string | null): boolean {
  const [porCambios, setPorCambios] = useState(() => esCursor(huella));
  if (huella !== null && huella !== HUELLA_INCOMPLETA && esCursor(huella) !== porCambios)
    setPorCambios(!porCambios);
  return porCambios;
}

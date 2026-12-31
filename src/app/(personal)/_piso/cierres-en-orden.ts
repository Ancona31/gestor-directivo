"use client";

import type { Resultado } from "./acciones";
import { noSePudo } from "./en-camino";

/** Mientras esperaba se cerró la sesión: no se manda a nombre de quien sigue. */
export const CAMBIO_LA_SESION = {
  ok: false,
  error: "No se guardó: cambió la sesión. Vuelve a intentarlo.",
} as const;

/**
 * Lo que cierra un pendiente, detrás del «No se pudo» de ESE pendiente si todavía va en camino
 * (cola-de-no-se-pudo.ts). Los demás pendientes no esperan. `de`: cuál de sus datos es el pendiente
 * (el primero). `cierra`: al guardarse queda cerrado siempre (con 0 donadores o «No apto», no).
 */
export function enOrden<A extends unknown[], T>(
  accion: (...a: A) => Promise<Resultado<T>>,
  { de = 0, cierra = true }: { de?: number; cierra?: boolean } = {},
): (...a: A) => Promise<Resultado<T>> {
  return async (...a) => {
    const id = a[de];
    if (typeof id !== "string") return accion(...a);
    if (!(await noSePudo.esperar(id))) return CAMBIO_LA_SESION;
    const r = await accion(...a);
    if (r.ok && cierra) noSePudo.seCerro(id);
    return r;
  };
}

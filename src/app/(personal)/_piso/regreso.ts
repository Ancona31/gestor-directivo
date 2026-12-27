"use client";

import { useCallback, useEffect, useRef } from "react";
import type { ContextoPendiente } from "./contexto";

/** Lo que tarda en dejar de contar como recién regresado: más que cualquier espera de las listas. */
const REGRESO_MS = 1_000;

/**
 * El pendiente que regresó porque quien mira tocó «Deshacer»: es el suyo y su toque no espera. La base lo abre
 * con otro id (lo cerrado no se reabre), así que se reconoce por ser el mismo pendiente del mismo paciente.
 */
export function useRegreso(registro: ReadonlyMap<string, ContextoPendiente>) {
  const vistos = useRef(new Map<string, { que: string; desde: number }>());
  const deshechos = useRef(new Map<string, number>());
  useEffect(() => {
    for (const [id, c] of registro)
      if (!vistos.current.has(id))
        vistos.current.set(id, {
          que: [c.estanciaId, c.tipo, c.descripcion ?? ""].join("|"),
          desde: performance.now(),
        });
  }, [registro]);
  /** Se deshizo aquí. */
  const alDeshacer = useCallback((id: string) => {
    const que = vistos.current.get(id)?.que;
    if (que) deshechos.current.set(que, performance.now());
  }, []);
  const regreso = useCallback((id: string | undefined) => {
    const v = id ? vistos.current.get(id) : undefined;
    const en = v && deshechos.current.get(v.que);
    return en !== undefined && performance.now() - Math.max(en, v!.desde) < REGRESO_MS;
  }, []);
  return { alDeshacer, regreso };
}

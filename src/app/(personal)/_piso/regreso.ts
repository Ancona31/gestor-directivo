"use client";

import { useCallback, useEffect, useRef } from "react";
import type { ContextoPendiente } from "./contexto";
import { ESPERA_MS } from "./esperados";

/** Lo que tarda en dejar de contar como recién regresado: más que cualquier espera de las listas. */
const REGRESO_MS = 1_000;

/**
 * El pendiente que regresó porque quien mira tocó «Deshacer»: es el suyo y su toque no espera. La base lo abre
 * con otro id (lo cerrado no se reabre), así que se reconoce por ser el mismo pendiente del mismo paciente.
 */
export function useRegreso(registro: ReadonlyMap<string, ContextoPendiente>) {
  const vistos = useRef(new Map<string, string>());
  /** Lo que se deshizo aquí y todavía no regresa. */
  const deshechos = useRef(new Map<string, number>());
  /** Los que regresaron, y cuándo. */
  const regresaron = useRef(new Map<string, number>());
  const alRegresar = useCallback((id: string, que: string) => {
    const en = deshechos.current.get(que);
    if (en === undefined) return;
    // Cada «Deshacer» regresa uno: otro igual que llegue después lo agregó otra persona.
    deshechos.current.delete(que);
    const ahora = performance.now();
    if (ahora - en < ESPERA_MS) regresaron.current.set(id, ahora);
  }, []);
  useEffect(() => {
    for (const [id, c] of registro)
      if (!vistos.current.has(id)) {
        const que = [c.estanciaId, c.tipo, c.descripcion ?? ""].join("|");
        vistos.current.set(id, que);
        alRegresar(id, que);
      }
  }, [registro, alRegresar]);
  /** Se tocó «Deshacer» aquí: la lectura con el que regresa puede llegar antes que la respuesta. */
  const alDeshacer = useCallback((id: string) => {
    const que = vistos.current.get(id);
    if (que) deshechos.current.set(que, performance.now());
    return {
      // Mientras llega la lectura, el de antes vuelve a verse.
      guardado: () => void regresaron.current.set(id, performance.now()),
      fallo: () => void (que && deshechos.current.delete(que)),
    };
  }, []);
  /** `cayo`: la hora del toque. */
  const regreso = useCallback((id: string | undefined, cayo: number) => {
    const en = id ? regresaron.current.get(id) : undefined;
    // Un toque de antes de que regresara iba a otro.
    return en !== undefined && cayo >= en && cayo - en < REGRESO_MS;
  }, []);
  return { alDeshacer, regreso };
}

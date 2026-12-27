"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import {
  escogido,
  primerElegido,
  siguienteElegido,
  type Elegido,
  type Objetivo,
  type QuienMira,
} from "@/lib/dominio/pendientera/elegido";
import { RECIEN_MOVIDO_MS } from "../_piso/se-asienta";

/**
 * Lo elegido en la pantalla (la regla, en `pendientera/elegido.ts`). `listo()`: ¿lo que se toca ahora
 * es lo que la persona escogió? El dedo que ya venía cuando cambió, o el segundo de un doble toque en
 * «Seguir con», no cuenta (las flechas y los renglones no estorban: no están donde el botón). `de`: la primera pintura (null) y el cambio de aparato empiezan de nuevo.
 */
export function useElegido(ahora: readonly Objetivo[], quien: QuienMira, de: string | null) {
  const [guardado, setGuardado] = useState(() => ({ de, v: primerElegido(ahora, quien) }));
  const elegido: Elegido =
    guardado.de === de ? siguienteElegido(guardado.v, ahora, quien) : primerElegido(ahora, quien);
  if (elegido !== guardado.v) setGuardado({ de, v: elegido });

  const visto = useRef(elegido);
  const desde = useRef(Number.NEGATIVE_INFINITY);
  useLayoutEffect(() => {
    const antes = visto.current;
    visto.current = elegido;
    if (antes.clave !== elegido.clave && (elegido.como === "solo" || elegido.como === "vuelve"))
      desde.current = performance.now();
  }, [elegido]);

  const escoger = (n: number) => setGuardado({ de, v: escogido(elegido, ahora, n) });
  return {
    elegido,
    escoger,
    /** «Seguir con»: su botón deja su lugar al que actúa. */
    seguirCon: (n: number) => {
      desde.current = performance.now();
      escoger(n);
    },
    listo: () => !elegido.suelto && performance.now() - desde.current >= RECIEN_MOVIDO_MS,
  };
}

/** Una lista de botones que se recorre sola: el toque que ya venía a un renglón no cae en otro. */
export function useRecorrida(ids: string): () => boolean {
  const antes = useRef(ids);
  const desde = useRef(Number.NEGATIVE_INFINITY);
  useLayoutEffect(() => {
    if (antes.current === ids) return;
    antes.current = ids;
    desde.current = performance.now();
  }, [ids]);
  return useCallback(() => performance.now() - desde.current < RECIEN_MOVIDO_MS, []);
}

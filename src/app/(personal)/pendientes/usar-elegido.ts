"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { useEspera } from "../_piso/espera-propia";
import {
  escogido,
  primerElegido,
  siguienteElegido,
  type Elegido,
  type Objetivo,
  type QuienMira,
} from "@/lib/dominio/pendientera/elegido";
import { loTrajoSuToque, RECIEN_PROPIO_MS } from "@/lib/dominio/pendientera/toque-propio";

const RECIEN_CAMBIO_MS = 450;

/**
 * Lo elegido en la pantalla (la regla, en `pendientera/elegido.ts`). `listo()`: ¿lo que se toca ahora
 * es lo que la persona escogió? El dedo que ya venía cuando cambió, o el segundo de un doble toque propio
 * (`pendientera/toque-propio.ts`), no cuenta. Escoger con las flechas o en su renglón quita esa espera. `de`: la primera
 * pintura (null) y el cambio de aparato empiezan de nuevo.
 */
export function useElegido(ahora: readonly Objetivo[], quien: QuienMira, de: string | null) {
  const [guardado, setGuardado] = useState(() => ({ de, v: primerElegido(ahora, quien) }));
  const elegido: Elegido =
    guardado.de === de ? siguienteElegido(guardado.v, ahora, quien) : primerElegido(ahora, quien);
  if (elegido !== guardado.v) setGuardado({ de, v: elegido });

  const visto = useRef({ de, elegido });
  const ajeno = useEspera(RECIEN_CAMBIO_MS);
  const propio = useEspera(RECIEN_PROPIO_MS);
  useLayoutEffect(() => {
    const { de: deAntes, elegido: antes } = visto.current;
    visto.current = { de, elegido };
    const otro = antes.clave !== elegido.clave && ["solo", "vuelve"].includes(elegido.como);
    if (otro || (elegido.suelto && !antes.suelto)) ajeno.empezar();
    if (deAntes === de && loTrajoSuToque(antes, elegido)) propio.empezar();
  }, [de, elegido, ajeno, propio]);

  const escoger = (n: number) => setGuardado({ de, v: escogido(elegido, ahora, n) });
  return {
    elegido,
    escoger: (n: number) => {
      propio.quitar();
      escoger(n);
    },
    /** «Seguir con»: su botón sale donde estaba el que actúa, y le deja su lugar. */
    seguirCon: (n: number) => {
      if (ajeno.corre() || propio.corre()) return;
      propio.empezar();
      escoger(n);
    },
    listo: () => !elegido.suelto && !ajeno.corre() && !propio.corre(),
  };
}

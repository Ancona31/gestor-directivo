"use client";

import { useLayoutEffect, useRef } from "react";
import type { Objetivo } from "@/lib/dominio/pendientera/elegido";
import { loHizoQuienMira } from "@/lib/dominio/pendientera/propio";
import { RECIEN_MOVIDO_MS } from "../_piso/se-asienta";

/**
 * Si lo que se ve cambió solo (otra persona lo cerró, egresó), el toque que ya venía no cuenta:
 * dice si acaba de pasar. `de`: la primera pintura (null) y el cambio de aparato no son de otra persona.
 */
export function useRecienCambio(
  vista: Pick<Objetivo, "clave" | "actos"> | null,
  de: string | null,
  actosDe: (pendienteId: string) => readonly string[],
): () => boolean {
  const antes = useRef({ vista, de });
  const en = useRef(Number.NEGATIVE_INFINITY);
  useLayoutEffect(() => {
    const a = antes.current;
    antes.current = { vista, de };
    // La clave de una tanda es de su clase: con la misma, puede haber entrado otro paciente.
    const entro = Object.keys(vista?.actos ?? {}).some((id) => !(id in (a.vista?.actos ?? {})));
    if (a.vista?.clave === vista?.clave && a.de === de && !entro) return;
    const propio = a.de !== de || (a.vista !== null && loHizoQuienMira(a.vista.actos, actosDe));
    en.current = propio ? Number.NEGATIVE_INFINITY : performance.now();
  });
  return () => performance.now() - en.current < RECIEN_MOVIDO_MS;
}

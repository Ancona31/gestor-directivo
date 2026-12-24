"use client";

import { useRef, useState } from "react";
import { colaAcomodada, type ColaAcomodable } from "@/lib/dominio/quirofano/mi-servicio/cola";
import type { ColaMs, ResultadoMs } from "@/lib/dominio/quirofano/mi-servicio/tipos";
import { ordenarColaMsAccion } from "@/lib/servidor/quirofano/mi-servicio/acciones";
import { conComprobacion, seQueda, SIN_SABER, sinRespuesta } from "./conComprobacion";

/**
 * El acomodo a mano de la cola: se ve al soltar y se guarda para todo el servicio; si la base no lo
 * acepta, regresa y se avisa. Si se pierde la respuesta, primero se mira si quedó. Sin ids, vuelve al
 * orden sugerido.
 */
export function useAcomodo(
  base: ColaMs,
  refrescar: () => void,
  /** No se guardó, o no se sabe (`revisar` lo mira sin volver a mandarlo). */
  alFallar: (r: ResultadoMs<object> & { ok: false }, revisar: () => void) => void,
): { cola: ColaMs; acomodar: (p: ColaAcomodable, ids: readonly string[]) => void } {
  const [local, setLocal] = useState<{ base: ColaMs; cola: ColaMs } | null>(null);
  const cola = local?.base === base ? local.cola : base;
  const dudas = useRef(new Set<string>());
  const guardar = async (p: ColaAcomodable, ids: readonly string[], soloRevisar = false) => {
    const r = await conComprobacion({
      op: { op: "ordenarCola", cola: p, ids },
      lanzar: () => ordenarColaMsAccion({ cola: p, ids: [...ids] }).catch(sinRespuesta),
      antes: null,
      dudas: dudas.current,
      soloRevisar,
    });
    if (!r.ok) {
      setLocal(null);
      alFallar(r, () => void guardar(p, ids, true));
      // Sin red no hay qué releer.
      if (seQueda(r) && r.pista === SIN_SABER) return;
    }
    refrescar();
  };
  const acomodar = (p: ColaAcomodable, ids: readonly string[]) => {
    if (ids.length) setLocal({ base, cola: colaAcomodada(cola, p, ids) });
    void guardar(p, ids);
  };
  return { cola, acomodar };
}

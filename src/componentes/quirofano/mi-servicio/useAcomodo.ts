"use client";

import { useState } from "react";
import { colaAcomodada, type ColaAcomodable } from "@/lib/dominio/quirofano/mi-servicio/cola";
import type { ColaMs } from "@/lib/dominio/quirofano/mi-servicio/tipos";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { ordenarColaMsAccion } from "@/lib/servidor/quirofano/mi-servicio/acciones";

/**
 * El acomodo a mano de la cola: se ve al soltar y se guarda para todo el servicio; si la base no lo
 * acepta, regresa y se avisa. Sin ids, vuelve al orden sugerido.
 */
export function useAcomodo(
  base: ColaMs,
  refrescar: () => void,
  avisar: (mensaje: string) => void,
): { cola: ColaMs; acomodar: (p: ColaAcomodable, ids: readonly string[]) => void } {
  const [local, setLocal] = useState<{ base: ColaMs; cola: ColaMs } | null>(null);
  const cola = local?.base === base ? local.cola : base;
  const acomodar = (p: ColaAcomodable, ids: readonly string[]) => {
    if (ids.length) setLocal({ base, cola: colaAcomodada(cola, p, ids) });
    void ordenarColaMsAccion({ cola: p, ids: [...ids] })
      .catch(fallaDeAccionCallada)
      .then((r) => {
        if (!r?.ok) {
          setLocal(null);
          avisar(r?.mensaje ?? "No se guardó el orden. Vuelve a intentarlo.");
        }
        refrescar();
      });
  };
  return { cola, acomodar };
}

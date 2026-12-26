"use client";

import { useId, useLayoutEffect, useSyncExternalStore } from "react";

/**
 * ¿Hay un aviso con «Deshacer» a la vista (la barra «Sigue» o el aviso del piso)? Se va solo en
 * segundos, así que nada debe abrirse encima: el aviso de prioritarios espera a que se vaya o a que
 * la persona lo use, y entonces sale. Cada uno lo anuncia mientras se pueda usar.
 */
const aLaVista = new Set<string>();
const oyentes = new Set<() => void>();

export function anunciarDeshacer(quien: string, visible: boolean) {
  if (aLaVista.has(quien) === visible) return;
  if (visible) aLaVista.add(quien);
  else aLaVista.delete(quien);
  for (const o of oyentes) o();
}

export function suscribirDeshacer(oyente: () => void): () => void {
  oyentes.add(oyente);
  return () => {
    oyentes.delete(oyente);
  };
}

export const hayDeshacerALaVista = () => aLaVista.size > 0;

/** Lo anuncia quien lo pinta; al desmontarse deja de contar. */
export function useAnunciaDeshacer(visible: boolean) {
  const quien = useId();
  useLayoutEffect(() => {
    anunciarDeshacer(quien, visible);
    return () => anunciarDeshacer(quien, false);
  }, [quien, visible]);
}

export function useDeshacerALaVista(): boolean {
  return useSyncExternalStore(suscribirDeshacer, hayDeshacerALaVista, () => false);
}

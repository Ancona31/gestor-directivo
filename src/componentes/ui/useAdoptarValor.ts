"use client";

import { useEffectEvent, useLayoutEffect, useSyncExternalStore, type RefObject } from "react";

const sinCambios = () => () => {};

/**
 * La página se ve antes de que React la tome: lo que la persona elige o escribe en ese rato ya está
 * en el campo, pero el estado sigue con el valor del servidor y el primer redibujo lo regresaba sin
 * avisar (React no repite esos cambios). Al hidratar, si el campo dice otra cosa que `valor`, se
 * avisa a `alCambiar` como si se acabara de poner. Va en el layout effect para adelantarse a
 * cualquier redibujo. Fuera de la hidratación no hace nada: ahí el campo siempre sale con `valor`.
 */
export function useAdoptarValor(
  ref: RefObject<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null>,
  valor: string,
  alCambiar: (valor: string) => void,
) {
  const hidratando = useSyncExternalStore(
    sinCambios,
    () => false,
    () => true,
  );
  const adoptar = useEffectEvent(() => {
    const campo = ref.current;
    if (hidratando && campo && campo.value !== valor) alCambiar(campo.value);
  });
  useLayoutEffect(() => adoptar(), []);
}

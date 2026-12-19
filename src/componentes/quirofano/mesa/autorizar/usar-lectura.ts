"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Lee algo con una acción de servidor al montar (si `activo`) y cada vez que cambia `clave` (p. ej.
 * `lectura.generadoEn`: la mesa se refrescó) o se pide `recargar()`. El valor llega en la
 * devolución (nunca dentro del efecto). `undefined`: todavía no llega.
 */
export function useLectura<T>(
  leer: () => Promise<T>,
  activo: boolean,
  clave: unknown,
): [T | undefined, () => void] {
  const [valor, setValor] = useState<T | undefined>(undefined);
  const [vuelta, setVuelta] = useState(0);
  const lector = useRef(leer);
  useEffect(() => {
    lector.current = leer;
  });
  useEffect(() => {
    if (!activo) return;
    let vivo = true;
    void lector.current().then((v) => {
      if (vivo) setValor(v);
    });
    return () => {
      vivo = false;
    };
  }, [activo, clave, vuelta]);
  const recargar = useCallback(() => setVuelta((n) => n + 1), []);
  return [valor, recargar];
}

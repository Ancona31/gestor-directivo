"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Lee algo con una acción de servidor al montar (si `activo`) y cada vez que cambia `clave` (p. ej.
 * `lectura.generadoEn`: la mesa se refrescó) o se pide `recargar()`. El valor llega en la
 * devolución (nunca dentro del efecto). `undefined`: todavía no llega. Con `inicial` (lo que ya leyó
 * el servidor) no se vuelve a leer al montar.
 */
export function useLectura<T>(
  leer: () => Promise<T>,
  activo: boolean,
  clave: unknown,
  inicial?: T,
): [T | undefined, () => void] {
  const [valor, setValor] = useState<T | undefined>(inicial);
  const [vuelta, setVuelta] = useState(0);
  const lector = useRef(leer);
  const leida = useRef(inicial !== undefined ? clave : null);
  useEffect(() => {
    lector.current = leer;
  });
  useEffect(() => {
    if (!activo) return;
    const yaLeida = leida.current === clave && !vuelta;
    leida.current = null;
    if (yaLeida) return;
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

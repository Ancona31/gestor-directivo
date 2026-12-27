"use client";

import { useCallback, useState } from "react";

/**
 * Como `useTransition` para guardar o leer, sin ser una transición: React no muestra otra pantalla mientras una
 * transición espera su respuesta, y con la red lenta «atrás» y los enlaces no responderían hasta que contestara.
 */
export function useEnCurso(): [boolean, (tarea: () => Promise<unknown>) => void] {
  const [cuantas, setCuantas] = useState(0);
  const iniciar = useCallback((tarea: () => Promise<unknown>) => {
    setCuantas((n) => n + 1);
    tarea()
      // Como en una transición: lo que nadie atendió llega a la pantalla de error.
      .catch((e: unknown) =>
        setCuantas(() => {
          throw e;
        }),
      )
      .finally(() => setCuantas((n) => n - 1));
  }, []);
  return [cuantas > 0, iniciar];
}

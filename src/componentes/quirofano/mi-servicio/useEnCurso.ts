"use client";

import { unstable_rethrow } from "next/navigation";
import { useCallback, useState } from "react";
import { fallaDeAccion } from "@/lib/navegacion/acciones";

/**
 * Como `useTransition` para guardar o leer, sin ser una transición: React no muestra otra pantalla mientras una
 * transición espera su respuesta, y con la red lenta «atrás» y los enlaces no responderían hasta que contestara.
 */
export function useEnCurso(): [boolean, (tarea: () => Promise<unknown>) => void] {
  const [cuantas, setCuantas] = useState(0);
  const iniciar = useCallback((tarea: () => Promise<unknown>) => {
    setCuantas((n) => n + 1);
    tarea()
      .catch((e: unknown) => {
        try {
          unstable_rethrow(e);
        } catch {
          // Lo de Next (la sesión terminó: a otra página) lo atiende quien lo atendería al pintar.
          return setCuantas(() => {
            throw e;
          });
        }
        // Lo demás se avisa: la pantalla puede estar ya oculta, y ahí no se vería.
        fallaDeAccion(e);
      })
      .finally(() => setCuantas((n) => n - 1));
  }, []);
  return [cuantas > 0, iniciar];
}

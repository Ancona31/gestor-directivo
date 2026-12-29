"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { quitarDeLaBarra, yaSeQuito } from "@/lib/navegacion/direccion-propia";

/**
 * `?programar=<cirugía>`: con cuál se llegó («Mi servicio» y la mesa de la colegiada). `n` sube con cada llegada; `id` se
 * queda en nada con `alSoltar`.
 */
export function useLlegadaDeProgramar(programarInicial: string | null) {
  // Cada toque a «Programar» es una llegada, y se atiende una vez. Next conserva esta pantalla armada al salir: la
  // siguiente llegada la encuentra como se quedó, quizá con la anterior tomada. Con «atrás» no se llega de nuevo.
  const [llegada, setLlegada] = useState(() => ({
    n: 0,
    id: programarInicial && !yaSeQuito("programar", programarInicial) ? programarInicial : null,
  }));
  const montada = useRef(false);
  // Sin dependencias: la misma persona otra vez no cambia ninguna. Antes de pintar, para que nunca se vea la anterior.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- no se repite: al atenderla, sale de la barra.
  useLayoutEffect(() => {
    const primera = !montada.current;
    montada.current = true;
    const id = new URLSearchParams(window.location.search).get("programar")?.toLowerCase();
    const llego = !!id && id === programarInicial;
    const nueva = llego && !yaSeQuito("programar", id);
    if (llego) quitarDeLaBarra("programar");
    // Next pudo armarla oculta, con una que se dejó cargando: al verse por primera vez, solo vale la de la barra.
    const quien = nueva ? id : null;
    if (primera ? llegada.id !== quien : nueva) setLlegada((x) => ({ n: x.n + 1, id: quien }));
  });
  /** Ya se soltó o se programó: si la pantalla se vuelve a montar (girar la tableta), no se toma otra vez. */
  const alSoltar = useCallback(
    () => setLlegada((x) => (x.id === null ? x : { ...x, id: null })),
    [],
  );
  return { ...llegada, alSoltar };
}

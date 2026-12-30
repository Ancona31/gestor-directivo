import type { MouseEvent } from "react";
import { sinSegundoToque } from "./segundo-toque";

/** Lo que dice que la persona ya está otra vez en la página. */
const VUELVE = ["pointermove", "pointerdown", "keydown", "touchstart"] as const;

/** Cuándo volvió la persona, y a cuál aviso. */
export interface Vuelta {
  cual: unknown;
  en: number;
}

/**
 * Cierra el aviso `duracion` ms después de que la persona vuelve (mueve, toca o teclea). `memoria` recuerda que ya volvió
 * a este mismo aviso: si la pantalla se redibuja, sigue el tiempo que le quedaba y no espera otro toque; otro aviso sí
 * espera. Contesta cómo soltarlo.
 */
export function cerrarDesdeQueVuelve(
  memoria: { current: Vuelta | null },
  cual: unknown,
  duracion: number,
  cerrar: () => void,
): () => void {
  let reloj = 0;
  const dejarDeEsperar = () => {
    for (const x of VUELVE) window.removeEventListener(x, volvio, { capture: true });
  };
  const contar = (ms: number) => {
    reloj = window.setTimeout(cerrar, Math.max(0, ms));
  };
  const volvio = () => {
    dejarDeEsperar();
    memoria.current = { cual, en: performance.now() };
    contar(duracion);
  };
  const ya = memoria.current;
  if (ya && ya.cual === cual) contar(ya.en + duracion - performance.now());
  else for (const x of VUELVE) window.addEventListener(x, volvio, { capture: true });
  return () => {
    dejarDeEsperar();
    window.clearTimeout(reloj);
  };
}

/** Una de las salidas del aviso (`acciones`). Primero se cierra: lo que se elige puede dar otro aviso en el mismo toque. */
export function elegirDelAviso(
  e: Pick<MouseEvent, "stopPropagation" | "clientX" | "clientY" | "detail">,
  alCerrar: () => void,
  alElegir: () => void,
): void {
  e.stopPropagation();
  sinSegundoToque(e);
  alCerrar();
  alElegir();
}

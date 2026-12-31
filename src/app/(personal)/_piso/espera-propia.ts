"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent as ClicDeReact,
  type RefObject,
} from "react";
import {
  dedos,
  espera,
  RECIEN_PROPIO_MS,
  type Reloj,
} from "@/lib/dominio/pendientera/toque-propio";

const DEDOS = dedos();
if (typeof window !== "undefined") {
  const alInstante = { capture: true, passive: true };
  window.addEventListener("pointerdown", (e) => DEDOS.cayo(e.pointerId, e.timeStamp), alInstante);
  window.addEventListener("pointercancel", DEDOS.cancelado, alInstante);
}
/** Cuándo cayó el dedo del clic (o la tecla) que se atiende, en el reloj de `performance.now()`. */
export const horaDelToque = (e?: MouseEvent | ClicDeReact): number =>
  DEDOS.hora(
    (e && "nativeEvent" in e ? e.nativeEvent : (e ?? window.event)) ?? {},
    performance.now(),
  );

/**
 * Avisa a qué hora se vio lo que acaba de cambiar: en cuanto se pinta ese cuadro. Con el aparato lento pasan decenas de
 * ms desde que se mide. `enCuadro`: ya se está armando el cuadro (al medir tamaños o al deslizar).
 * Con la pestaña oculta no se pinta nada, y nadie está tocando.
 */
export function alVerse(f: (en: number) => void, enCuadro = false) {
  const alTerminar = () => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      f(performance.now());
    };
    port2.postMessage(null);
  };
  if (enCuadro || document.hidden) alTerminar();
  else requestAnimationFrame(alTerminar);
}

const RELOJ: Reloj = {
  ahora: () => performance.now(),
  // Así ningún botón tiene que pasar su evento.
  toque: () => horaDelToque(),
  alPintar: (f) => {
    // El primer cuadro es antes de pintar; el segundo, ya pintado.
    let cuadro = requestAnimationFrame(() => (cuadro = requestAnimationFrame(f)));
    return () => cancelAnimationFrame(cuadro);
  },
};

/** La regla, en `pendientera/toque-propio.ts`. */
export function useEspera(ms: number) {
  const [e] = useState(() => espera(ms, RELOJ));
  useEffect(() => e.quitar, [e]);
  return e;
}

/**
 * La hoja que abrió un toque no recibe el segundo: caería en lo que quedó bajo el dedo. Cuida toda la hoja donde está
 * `dentro`, una vez por apertura. Las teclas no apuntan a un lugar y sí cuentan.
 */
export function useSinSegundoToque(dentro: RefObject<HTMLElement | null>, abierta: boolean) {
  const recien = useEspera(RECIEN_PROPIO_MS);
  const contada = useRef(false);
  useLayoutEffect(() => {
    const hoja = dentro.current?.closest("dialog");
    if (!abierta || !hoja) {
      contada.current = false;
      return;
    }
    // Con «atrás» la hoja vuelve a verse, pero no la abrió un toque.
    if (!contada.current) recien.empezar();
    contada.current = true;
    const alTocar = (e: MouseEvent) => {
      const conTecla = e.type === "click" && !e.detail && !e.clientX && !e.clientY;
      if (conTecla || !recien.corre()) return;
      e.preventDefault();
      e.stopPropagation();
    };
    // `mousedown`: que tampoco lleve el foco al campo.
    const TOQUES = ["mousedown", "click"] as const;
    for (const t of TOQUES) hoja.addEventListener(t, alTocar, true);
    return () => {
      for (const t of TOQUES) hoja.removeEventListener(t, alTocar, true);
    };
  }, [dentro, abierta, recien]);
}

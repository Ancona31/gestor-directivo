"use client";

import { useEffect, useRef } from "react";
import {
  anclajeAplica,
  contenidoAlterno,
  desfaseDelViewport,
  desfaseEstable,
  EVENTO_VIEWPORT,
} from "@/lib/navegacion/viewport";

function escribiendo(): boolean {
  const a = document.activeElement as HTMLElement | null;
  if (!a) return false;
  if (a.isContentEditable) return true;
  if (a.tagName === "TEXTAREA" || a.tagName === "SELECT") return true;
  if (a.tagName !== "INPUT") return false;
  const tipo = (a as HTMLInputElement).type;
  return !["button", "checkbox", "radio", "range", "submit", "reset", "file", "color"].includes(
    tipo,
  );
}

/**
 * Ancla de los fijos de abajo (b1). La barra de pestañas, la pastilla del pase y la barra «Sigue»
 * van con `bottom` + zona segura, hijas de ancestros sin transform: en cualquier navegador sano no
 * necesitan nada. Esto cubre el defecto de WebKit en la app instalada del iPhone, donde tras girar
 * el aparato el viewport de diseño se queda con el alto de la orientación anterior y todo lo fijo
 * abajo se pinta a media pantalla (ver src/lib/navegacion/viewport.ts).
 *
 * Solo corre en la app instalada de iPhone/iPad (anclajeAplica). Mide un centinela fijo (`bottom: 0`,
 * alto 0) contra el fondo visible al girar, al cambiar de tamaño, al volver a la app y al desplazar.
 * Solo actúa con dos medidas fiables e iguales separadas por dos cuadros (desfaseEstable): durante
 * el rebote de iOS (estirar más allá del principio o del final) la medida cambia cuadro a cuadro o
 * no es fiable, y no se toca nada; se vuelve a mirar al poco, cuando el rebote termina. Si el
 * desfase es estable:
 *  1. reasigna el meta viewport (WebKit recalcula el viewport de diseño);
 *  2. si en el cuadro siguiente sigue desfasado, compensa: `--desfase-viewport` en <html>, que
 *     los fijos de abajo y la barra lateral restan de su `bottom`. El centinela no lo usa, así que
 *     la medida es siempre la cruda y la compensación se quita sola cuando WebKit se corrige.
 */
export function AnclaViewport() {
  const centinela = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const instalada =
      (navigator as Navigator & { standalone?: boolean }).standalone === true ||
      window.matchMedia("(display-mode: standalone)").matches;
    if (
      !anclajeAplica({
        agente: navigator.userAgent,
        puntosTactiles: navigator.maxTouchPoints,
        instalada,
      })
    )
      return;
    const html = document.documentElement;
    let cuadro = 0;
    let reintento = 0;

    let reintentos = 0;
    let espera = 0;

    const medir = () => {
      const c = centinela.current;
      if (!c) return 0;
      const vv = window.visualViewport;
      return desfaseDelViewport({
        centinela: c.getBoundingClientRect().top,
        altoVisible: vv?.height ?? window.innerHeight,
        desplazamientoVisible: vv?.offsetTop ?? 0,
        escala: vv?.scale ?? 1,
        escribiendo: escribiendo(),
        desplazamiento: window.scrollY,
        desplazamientoMaximo: html.scrollHeight - window.innerHeight,
      });
    };

    const compensar = (desfase: number) => {
      const previo = html.style.getPropertyValue("--desfase-viewport");
      const nuevo = desfase ? `${desfase}px` : "";
      if (previo === nuevo) return;
      if (nuevo) {
        html.style.setProperty("--desfase-viewport", nuevo);
        html.dataset.viewportDesfasado = String(desfase);
      } else {
        html.style.removeProperty("--desfase-viewport");
        delete html.dataset.viewportDesfasado;
      }
      window.dispatchEvent(new Event(EVENTO_VIEWPORT));
    };

    /** Dos cuadros después (lo que el giro o el recálculo terminan de acomodar). */
    const tras2Cuadros = (hacer: () => void) => {
      cancelAnimationFrame(reintento);
      reintento = requestAnimationFrame(() => {
        reintento = requestAnimationFrame(() => {
          reintento = 0;
          hacer();
        });
      });
    };

    /** Medida no fiable (rebote, transición): se deja todo como está y se mira de nuevo al poco. */
    const mirarLuego = () => {
      if (espera || reintentos >= 12) return;
      reintentos++;
      espera = window.setTimeout(() => {
        espera = 0;
        programar();
      }, 200);
    };

    const revisar = () => {
      cuadro = 0;
      const primera = medir();
      if (primera === null) return mirarLuego();
      tras2Cuadros(() => {
        const desfase = desfaseEstable(primera, medir());
        if (desfase === null) return mirarLuego();
        reintentos = 0;
        if (!desfase) return compensar(0);
        // 1. Que WebKit recalcule el viewport de diseño.
        const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
        if (meta) meta.content = contenidoAlterno(meta.content);
        // 2. Ya con el recálculo, lo que quede (si es fiable) se compensa.
        tras2Cuadros(() => {
          const resto = medir();
          if (resto !== null) compensar(resto);
        });
      });
    };

    // Dos cuadros: el giro y el cambio de tamaño terminan de acomodar después del evento.
    function programar() {
      if (cuadro) return;
      cuadro = requestAnimationFrame(() => {
        cuadro = requestAnimationFrame(revisar);
      });
    }
    const alVolver = () => {
      if (document.visibilityState === "visible") programar();
    };

    const vv = window.visualViewport;
    window.addEventListener("orientationchange", programar);
    window.addEventListener("resize", programar);
    window.addEventListener("pageshow", programar);
    window.addEventListener("scroll", programar, { passive: true });
    document.addEventListener("visibilitychange", alVolver);
    vv?.addEventListener("resize", programar);
    vv?.addEventListener("scroll", programar);
    programar();
    return () => {
      cancelAnimationFrame(cuadro);
      cancelAnimationFrame(reintento);
      clearTimeout(espera);
      window.removeEventListener("orientationchange", programar);
      window.removeEventListener("resize", programar);
      window.removeEventListener("pageshow", programar);
      window.removeEventListener("scroll", programar);
      document.removeEventListener("visibilitychange", alVolver);
      vv?.removeEventListener("resize", programar);
      vv?.removeEventListener("scroll", programar);
    };
  }, []);

  return (
    <div
      ref={centinela}
      aria-hidden="true"
      data-centinela-viewport=""
      className="pointer-events-none invisible fixed bottom-0 left-0 h-0 w-0"
    />
  );
}

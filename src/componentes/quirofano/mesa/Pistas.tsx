"use client";

import { useEffect, useRef } from "react";

/**
 * Burbujas de la mesa: una sola, en la capa superior (no la recorta ningún desplazamiento), para todo
 * lo que lleva `data-mesa-pista` (iconos y cuadros sin texto). Aparece con el cursor encima o con el
 * foco del teclado; el texto también está en su `aria-label`.
 */
export function Pistas() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const b = ref.current;
    if (!b || !window.matchMedia("(hover: hover)").matches) return;
    let temporizador = 0;
    let actual: HTMLElement | null = null;
    const ocultar = () => {
      window.clearTimeout(temporizador);
      actual = null;
      try {
        if (b.matches(":popover-open")) b.hidePopover();
      } catch {
        b.hidden = true;
      }
    };
    const mostrar = (el: HTMLElement) => {
      const texto = el.getAttribute("data-mesa-pista");
      // Arrastrando, lo dice la copia que sigue al puntero.
      if (!texto || document.body.hasAttribute("data-ms-arrastrando")) return;
      // Con las alergias abiertas, no se le encima.
      if (document.querySelector("[data-en-tarjeta][data-abierta]")) return;
      b.textContent = texto;
      try {
        if (!b.matches(":popover-open")) b.showPopover();
      } catch {
        b.hidden = false;
      }
      const r = el.getBoundingClientRect();
      const w = b.offsetWidth;
      const h = b.offsetHeight;
      const x = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), window.innerWidth - w - 8);
      const abajo = r.bottom + 8 + h < window.innerHeight;
      b.style.left = `${Math.round(x)}px`;
      b.style.top = `${Math.round(abajo ? r.bottom + 6 : r.top - h - 6)}px`;
    };
    const sobre = (e: Event) => {
      const el = (e.target as Element | null)?.closest?.<HTMLElement>("[data-mesa-pista]") ?? null;
      if (el === actual) return;
      ocultar();
      if (!el) return;
      actual = el;
      temporizador = window.setTimeout(() => mostrar(el), e.type === "focusin" ? 0 : 450);
    };
    document.addEventListener("pointerover", sobre);
    document.addEventListener("focusin", sobre);
    document.addEventListener("pointerdown", ocultar, true);
    document.addEventListener("scroll", ocultar, true);
    return () => {
      ocultar();
      document.removeEventListener("pointerover", sobre);
      document.removeEventListener("focusin", sobre);
      document.removeEventListener("pointerdown", ocultar, true);
      document.removeEventListener("scroll", ocultar, true);
    };
  }, []);
  return <div ref={ref} className="mesa-pista" popover="manual" role="tooltip" />;
}

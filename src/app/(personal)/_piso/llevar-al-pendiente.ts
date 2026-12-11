"use client";

import { useEffect, useState } from "react";
import { abrirSeccionQueContiene } from "./SeccionesFicha";

/** Cuadros (≈ 1.5 s) que se espera a que la ficha pinte el renglón antes de rendirse. */
const CUADROS = 90;

/**
 * Lleva la ficha abierta al renglón de un pendiente (`[id="pendiente-…"]`) y lo tiñe un momento
 * (`data-enfocado`, globals.css): «Ver y asignar», las listas de Resumen de piso y «Abrir» de los
 * prioritarios del tablero abren la ficha EN el pendiente, no arriba (a1-ver-y-asignar). Espera a
 * que la ficha visible (empujada o inspector) lo pinte; si no aparece (ya se cerró), no hace nada.
 * Si su sección está plegada (Ángel, 11 dic), la abre antes.
 * Devuelve la función que pide ir a uno.
 */
export function useLlevarAlPendiente(inicial: string | null = null) {
  const [pendienteId, setPendienteId] = useState<string | null>(inicial);
  useEffect(() => {
    if (!pendienteId) return;
    let vueltas = 0;
    let cuadro = 0;
    const buscar = () => {
      const el = [
        ...document.querySelectorAll<HTMLElement>(`[id="pendiente-${CSS.escape(pendienteId)}"]`),
      ].find((x) => x.getClientRects().length > 0);
      // Su sección plegada (protocolo o pendientes) se abre de momento; se busca otra vez en el
      // siguiente cuadro, ya pintado.
      if (el && abrirSeccionQueContiene(el)) {
        if (++vueltas < CUADROS) cuadro = requestAnimationFrame(buscar);
        else setPendienteId(null);
        return;
      }
      if (el) {
        el.scrollIntoView({ block: "center", behavior: "smooth" });
        el.setAttribute("data-enfocado", "");
        // El tinte se va solo (aunque el efecto ya se haya limpiado).
        window.setTimeout(() => el.removeAttribute("data-enfocado"), 2400);
        setPendienteId(null);
        return;
      }
      if (++vueltas < CUADROS) cuadro = requestAnimationFrame(buscar);
      else setPendienteId(null);
    };
    cuadro = requestAnimationFrame(buscar);
    return () => cancelAnimationFrame(cuadro);
  }, [pendienteId]);
  return setPendienteId;
}

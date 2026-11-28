"use client";

import { useEffect } from "react";
import { Resorte, RESORTES, tokenNumero } from "./resorte";

/** Elementos que se hunden con resorte al presionarlos (botones, enlaces con aspecto de botón). */
const SELECTOR = ".boton-resorte, [data-resorte]";
/** Margen alrededor del botón dentro del cual sigue "presionado" (como iOS). */
const HOLGURA = 18;

/**
 * 4A · Botón al presionarlo: se hunde a 0.95 al tocar (resorte 1 · 0.10 s) y
 * regresa con un rebote leve (0.55 · 0.36 s). Igual que `pressFx` de la maqueta:
 * si el dedo sale del botón (con holgura de 18 px) vuelve a su tamaño y, si
 * regresa, se hunde otra vez; con Enter o Espacio también se hunde.
 *
 * Un solo oyente para toda la app (montado en el layout raíz): cualquier
 * elemento con la clase `boton-resorte` (la ponen `clasesBoton` y los botones
 * de vidrio) o el atributo `data-resorte` recibe el efecto.
 */
export function ResortePresion() {
  useEffect(() => {
    const resortes = new WeakMap<HTMLElement, Resorte>();
    const escala = tokenNumero("--boton-escala-presion", 0.95);
    let actual: HTMLElement | null = null;

    const resorteDe = (el: HTMLElement) => {
      let r = resortes.get(el);
      if (!r) {
        r = new Resorte(0, RESORTES.botonPresion, (p) => {
          const s = 1 + (escala - 1) * p;
          el.style.scale = Math.abs(s - 1) < 0.0005 ? "" : s.toFixed(4);
        });
        resortes.set(el, r);
      }
      return r;
    };
    const hundir = (el: HTMLElement) => {
      const r = resorteDe(el);
      if (r.destino !== 1) r.ir(1, RESORTES.botonPresion);
    };
    const soltar = (el: HTMLElement) => {
      const r = resorteDe(el);
      if (r.destino !== 0) r.ir(0, RESORTES.botonRegreso);
    };
    const inactivo = (el: HTMLElement) =>
      el.matches(":disabled, [aria-disabled='true'], [aria-busy='true']");

    const alPresionar = (e: PointerEvent) => {
      if (e.button > 0) return;
      const el = (e.target as Element | null)?.closest<HTMLElement>(SELECTOR);
      if (!el || inactivo(el)) return;
      actual = el;
      hundir(el);
    };
    const alMover = (e: PointerEvent) => {
      if (!actual) return;
      const r = actual.getBoundingClientRect();
      const dentro =
        e.clientX > r.left - HOLGURA &&
        e.clientX < r.right + HOLGURA &&
        e.clientY > r.top - HOLGURA &&
        e.clientY < r.bottom + HOLGURA;
      if (dentro) hundir(actual);
      else soltar(actual);
    };
    const alSoltar = () => {
      if (!actual) return;
      soltar(actual);
      actual = null;
    };
    const alTeclaAbajo = (e: KeyboardEvent) => {
      if ((e.key !== "Enter" && e.key !== " ") || e.repeat) return;
      const el = (e.target as Element | null)?.closest<HTMLElement>(SELECTOR);
      if (el && !inactivo(el)) hundir(el);
    };
    const alTeclaArriba = (e: KeyboardEvent) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const el = (e.target as Element | null)?.closest<HTMLElement>(SELECTOR);
      if (el) soltar(el);
    };

    document.addEventListener("pointerdown", alPresionar, { passive: true });
    document.addEventListener("pointermove", alMover, { passive: true });
    document.addEventListener("pointerup", alSoltar, { passive: true });
    document.addEventListener("pointercancel", alSoltar, { passive: true });
    document.addEventListener("keydown", alTeclaAbajo);
    document.addEventListener("keyup", alTeclaArriba);
    return () => {
      document.removeEventListener("pointerdown", alPresionar);
      document.removeEventListener("pointermove", alMover);
      document.removeEventListener("pointerup", alSoltar);
      document.removeEventListener("pointercancel", alSoltar);
      document.removeEventListener("keydown", alTeclaAbajo);
      document.removeEventListener("keyup", alTeclaArriba);
    };
  }, []);
  return null;
}

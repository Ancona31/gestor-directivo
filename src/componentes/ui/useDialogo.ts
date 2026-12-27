"use client";

import { useEffect, useLayoutEffect, useRef, type KeyboardEvent } from "react";
import { mostrarDialogo, olvidarTurno } from "./orden-de-dialogos";
import { prefiereMenosMovimiento } from "./resorte";

const enfocables =
  'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/**
 * Abre/cierra un <dialog> modal con animación de salida por el mismo camino
 * (atributo data-cerrando mientras sale) y foco atrapado con Tab.
 */
// El nombre empieza con "use" porque así lo exigen las reglas de hooks de React.
export function useDialogo(abierto: boolean) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (abierto && !d.open) {
      d.removeAttribute("data-cerrando");
      const escena = document.querySelector<HTMLElement>("[data-escena]");
      if (escena) escena.style.transformOrigin = `50% ${window.scrollY + window.innerHeight / 2}px`;
      mostrarDialogo(d);
      return;
    }
    if (!abierto) olvidarTurno(d);
    if (!abierto && d.open) {
      if (prefiereMenosMovimiento()) {
        d.close();
        return;
      }
      d.setAttribute("data-cerrando", "");
      const terminar = () => {
        d.removeAttribute("data-cerrando");
        if (d.open) d.close();
      };
      const respaldo = window.setTimeout(terminar, 320);
      return () => window.clearTimeout(respaldo);
    }
  }, [abierto]);

  // Si la ruta se oculta (<Activity> de Next) o el componente se desmonta a media salida, la
  // limpieza de arriba cancela el respaldo que cerraba el <dialog>; uno modal abierto dejaría
  // inerte la página nueva. Se cierra aquí; al volver a mostrarse abierto, el efecto lo reabre.
  useLayoutEffect(
    () => () => {
      const d = ref.current;
      if (d?.open) d.close();
    },
    [],
  );

  function alTeclear(evento: KeyboardEvent<HTMLDialogElement>) {
    if (evento.key !== "Tab" || !ref.current) return;
    const elementos = Array.from(ref.current.querySelectorAll<HTMLElement>(enfocables)).filter(
      (el) => el.offsetParent !== null || el === document.activeElement,
    );
    if (elementos.length === 0) return;
    const primero = elementos[0];
    const ultimo = elementos[elementos.length - 1];
    if (evento.shiftKey && document.activeElement === primero) {
      evento.preventDefault();
      ultimo.focus();
    } else if (!evento.shiftKey && document.activeElement === ultimo) {
      evento.preventDefault();
      primero.focus();
    }
  }

  return { ref, alTeclear };
}

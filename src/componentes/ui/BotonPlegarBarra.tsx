"use client";

import { useEffect, useSyncExternalStore } from "react";
import {
  alternarEnRaiz,
  ATRIBUTOS_BARRA,
  CLAVES_BARRA,
  CONSULTA_AMPLIA,
  estadoBarra,
  esEstadoBarra,
  type AnchoBarra,
  type EstadoBarra,
} from "@/lib/navegacion/barra-lateral";
import { clases } from "./clases";
import { Icono } from "./Icono";

function anchoActual(): AnchoBarra {
  return window.matchMedia(CONSULTA_AMPLIA).matches ? "amplia" : "angosta";
}

/** Estado vigente en este ancho, leído del atributo de <html> (lo pone el guion del <head>). */
function estadoActual(): EstadoBarra {
  const ancho = anchoActual();
  return estadoBarra(ancho, document.documentElement.getAttribute(ATRIBUTOS_BARRA[ancho]));
}

function suscribir(avisar: () => void) {
  const consulta = window.matchMedia(CONSULTA_AMPLIA);
  consulta.addEventListener("change", avisar);
  const observador = new MutationObserver(avisar);
  observador.observe(document.documentElement, {
    attributes: true,
    attributeFilter: Object.values(ATRIBUTOS_BARRA),
  });
  // Otra pestaña del mismo aparato cambió la barra: se sigue igual aquí.
  const alAlmacen = (e: StorageEvent) => {
    for (const ancho of ["angosta", "amplia"] as const) {
      if (e.key !== CLAVES_BARRA[ancho]) continue;
      if (esEstadoBarra(e.newValue))
        document.documentElement.setAttribute(ATRIBUTOS_BARRA[ancho], e.newValue);
      else document.documentElement.removeAttribute(ATRIBUTOS_BARRA[ancho]);
    }
  };
  window.addEventListener("storage", alAlmacen);
  return () => {
    consulta.removeEventListener("change", avisar);
    observador.disconnect();
    window.removeEventListener("storage", alAlmacen);
  };
}

/** "plegada" | "abierta" en el cliente; null en el servidor y al hidratar. */
export function useEstadoBarraLateral(): EstadoBarra | null {
  return useSyncExternalStore(suscribir, estadoActual, () => null);
}

let plegando: number | undefined;

/** Pliega o despliega la barra en el ancho actual y lo recuerda en este aparato. */
export function alternarBarraLateral() {
  // El ancho solo se anima al plegar o desplegar (globals.css, `data-plegando`): al girar el
  // aparato o cambiar el tamaño de la ventana, la barra y el contenido toman su lugar en el acto.
  const raiz = document.documentElement;
  raiz.setAttribute("data-plegando", "");
  window.clearTimeout(plegando);
  plegando = window.setTimeout(() => raiz.removeAttribute("data-plegando"), 450);
  alternarEnRaiz(document.documentElement, anchoActual(), () => window.localStorage);
}

const esApple = () => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const sinSuscripcion = () => () => {};

/**
 * Botón de la barra lateral para plegarla o desplegarla. Atajo en Apple: Control+⌘+S, el de
 * «Mostrar u ocultar la barra lateral» de macOS (no choca con ⌘1…⌘9 ni con ⌘, de la app, ni con
 * Safari o Chrome). En Windows no hay combinación libre segura con Ctrl: solo el botón.
 * 44 px en pantallas táctiles, 28 px con puntero fino.
 */
export function BotonPlegarBarra({ className }: { className?: string }) {
  const estado = useEstadoBarraLateral();
  const apple = useSyncExternalStore(sinSuscripcion, esApple, () => false);

  useEffect(() => {
    if (!apple) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (!e.metaKey || !e.ctrlKey || e.altKey || e.shiftKey || e.code !== "KeyS") return;
      if (window.matchMedia("(max-width: 767px)").matches) return;
      e.preventDefault();
      alternarBarraLateral();
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [apple]);

  const etiqueta =
    estado === "plegada"
      ? "Desplegar la barra lateral"
      : estado === "abierta"
        ? "Plegar la barra lateral"
        : "Plegar o desplegar la barra lateral";

  return (
    <button
      type="button"
      data-plegar-barra=""
      onClick={alternarBarraLateral}
      aria-label={etiqueta}
      aria-expanded={estado === null ? undefined : estado === "abierta"}
      aria-keyshortcuts={apple ? "Control+Meta+S" : undefined}
      title={apple ? `${etiqueta} (⌃⌘S)` : etiqueta}
      className={clases(
        "boton-resorte texto-sobre-vidrio inline-flex size-toque shrink-0 items-center justify-center rounded-[9px] text-texto-secundario",
        "transition-colors duration-(--duracion-instante) active:bg-relleno [@media(hover:hover)]:hover:bg-relleno-suave",
        "[@media(pointer:fine)]:size-7",
        className,
      )}
    >
      <Icono nombre="barra-lateral" tamano={17} />
    </button>
  );
}

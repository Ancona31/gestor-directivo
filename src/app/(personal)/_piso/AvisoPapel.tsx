"use client";

import { useSyncExternalStore } from "react";
import { Icono } from "@/componentes/ui";

/**
 * Aviso antes de imprimir (j1, 3 dic): el diálogo de impresión de Chrome, Edge o Brave NO toma el
 * tamaño de papel del PDF; usa el de la impresora o el último que se eligió en ese navegador. Con
 * «A4» en el diálogo y carta en la bandeja, la hoja sale corrida y cortada de un lado (lo que vio
 * Ángel). El aviso dice qué dejar en el diálogo. Se cierra con «Entendido» y no vuelve en ese
 * navegador mientras el papel sea el mismo: el diálogo también recuerda su elección por navegador
 * (ajustes «pegajosos» de Chromium), así que la de ese navegador es la que cuenta. Si se elige otro
 * papel en el modal, vuelve a salir para ese papel.
 */
const CLAVE = "argus.aviso-papel.v1";
const EVENTO = "argus:aviso-papel";

function leer(): string {
  try {
    return window.localStorage.getItem(CLAVE) ?? "";
  } catch {
    return "";
  }
}

function suscribir(avisar: () => void) {
  window.addEventListener("storage", avisar);
  window.addEventListener(EVENTO, avisar);
  return () => {
    window.removeEventListener("storage", avisar);
    window.removeEventListener(EVENTO, avisar);
  };
}

export function AvisoPapel({
  papel,
  enElDialogo,
  medida,
  orientacion,
}: {
  /** «Carta». */
  papel: string;
  /** Como lo nombra el diálogo del navegador («Carta», «A4», «Legal»). */
  enElDialogo: string;
  /** «21.6 × 27.9 cm». */
  medida: string;
  orientacion: "horizontal" | "vertical";
}) {
  // En el servidor (y antes de leer el almacenamiento) no se muestra: nada parpadea.
  const visto = useSyncExternalStore(suscribir, leer, () => enElDialogo);
  if (visto === enElDialogo) return null;
  const entendido = () => {
    try {
      window.localStorage.setItem(CLAVE, enElDialogo);
    } catch {
      // Sin almacenamiento (navegación privada): se cierra solo por ahora.
    }
    window.dispatchEvent(new Event(EVENTO));
  };
  return (
    <div
      role="note"
      className="flex items-start gap-2.5 rounded-[12px] bg-naranja-suave px-3 py-2.5 text-subencabezado text-texto esquina-continua"
      data-aviso-papel=""
    >
      <span className="mt-0.5 text-naranja-texto">
        <Icono nombre="atencion" tamano={18} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p>
          <span className="font-semibold">
            Papel: {papel} {orientacion}
          </span>{" "}
          <span className="text-texto-secundario">({medida})</span>
        </p>
        <p className="text-pie text-texto-secundario">
          En el diálogo, «Más ajustes»:{" "}
          <b className="text-texto">Tamaño del papel: {enElDialogo}</b> y{" "}
          <b className="text-texto">Escala: Predeterminado</b> (no «Ajustar»). Con otro papel, la
          hoja sale corrida y cortada.
        </p>
        <button
          type="button"
          onClick={entendido}
          className="self-start text-pie font-semibold text-acento"
          data-aviso-papel-entendido=""
        >
          Entendido, no volver a mostrar
        </button>
      </div>
    </div>
  );
}

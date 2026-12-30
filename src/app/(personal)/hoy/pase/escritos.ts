"use client";

import { useSyncExternalStore } from "react";

/**
 * Lo escrito en «Agregar pendiente…» de cada paciente del pase, sin guardar todavía. Vive en la
 * visita al pase y no en su renglón: sigue ahí al cambiar de cama, de pestaña o con «atrás», y
 * escribir solo repinta ese renglón.
 */
export interface EscritosDelPase {
  de: (estancia: string) => string;
  poner: (estancia: string, texto: string) => void;
  /**
   * Se canceló la hoja: lo escrito regresa a su renglón, con lo que se haya corregido. Si quedó
   * vacía (se marcó el estudio que decía), regresa lo que la abrió.
   */
  devolver: (estancia: string, abiertaCon: string | undefined, texto: string) => void;
  /** Ya se mandó desde la hoja: su renglón queda libre para otro. */
  salio: (estancia: string, abiertaCon: string | undefined) => void;
  suscribir: (avisar: () => void) => () => void;
}

export function crearEscritos(): EscritosDelPase {
  const textos = new Map<string, string>();
  const oyentes = new Set<() => void>();
  const de = (estancia: string) => textos.get(estancia) ?? "";
  const poner = (estancia: string, texto: string) => {
    if (de(estancia) === texto) return;
    if (texto) textos.set(estancia, texto);
    else textos.delete(estancia);
    for (const avisar of oyentes) avisar();
  };
  /** ¿El renglón sigue con lo que abrió la hoja? Si ya se escribió otra cosa, esa no se toca. */
  const esLoMismo = (estancia: string, abiertaCon: string) => de(estancia).trim() === abiertaCon;
  return {
    de,
    poner,
    devolver(estancia, abiertaCon, texto) {
      if (abiertaCon === undefined) return;
      if (!de(estancia).trim() || esLoMismo(estancia, abiertaCon)) {
        poner(estancia, texto.trim() ? texto : abiertaCon);
      }
    },
    salio(estancia, abiertaCon) {
      if (abiertaCon !== undefined && esLoMismo(estancia, abiertaCon)) poner(estancia, "");
    },
    suscribir(avisar) {
      oyentes.add(avisar);
      return () => oyentes.delete(avisar);
    },
  };
}

export function useEscrito(escritos: EscritosDelPase, estancia: string): string {
  return useSyncExternalStore(
    escritos.suscribir,
    () => escritos.de(estancia),
    () => "",
  );
}

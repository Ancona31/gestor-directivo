"use client";

import { useState } from "react";
import { crearAMedias } from "@/lib/dominio/quirofano/a-medias";

/**
 * Los campos de texto que se guardan al salir de ellos: lo escrito sin guardar no se pierde aunque la ficha se vuelva a
 * leer, y guarda lo que se veía al empezar (`crearAMedias`).
 */
export function useAMedias<K extends string>(guardado: Record<K, string>) {
  const [, pintar] = useState(0);
  const [m] = useState(() => crearAMedias<K>(() => pintar((n) => n + 1)));
  return {
    /** Lo escrito, al momento: también dentro de un guardado que empezó antes. */
    de: m.de,
    valor: (k: K) => m.de(k)?.texto ?? guardado[k],
    visto: (k: K) => m.de(k)?.visto ?? guardado[k],
    escribir: (k: K, texto: string) => m.escribir(k, texto, guardado[k]),
    soltar: m.soltar,
    dejar: m.dejar,
    quedo: m.quedo,
  };
}

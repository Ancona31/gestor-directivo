"use client";

import { useState, useSyncExternalStore } from "react";
import type { Acto, Esperado } from "@/lib/dominio/pendientera/esperados";

/** Lo que se espera a que un acto propio se vea en lo leído. Después, un cambio igual ya no se toma por suyo. */
export const ESPERA_MS = 10_000;

interface Lo {
  lista: readonly Esperado[];
  /** Cuántos ha habido: no baja cuando uno deja de esperarse. */
  actos: number;
}
export interface Esperados {
  /** Se llama al enviar (no al abrir la hoja). `guardado`: contestó bien y empieza a contar; `fallo`: no se espera nada. */
  esperar: (acto: Acto) => { guardado: () => void; fallo: () => void };
  /** Lo que se dio por hecho no se guardó. */
  olvidarHecho: (id: string) => void;
  ver: () => Lo;
  suscribir: (f: () => void) => () => void;
}

export function crearEsperados(): Esperados {
  let lo: Lo = { lista: [], actos: 0 };
  const oyen = new Set<() => void>();
  const poner = (x: Lo) => {
    lo = x;
    for (const f of oyen) f();
  };
  const quitar = (es: (e: Esperado) => boolean) => {
    if (lo.lista.some(es)) poner({ ...lo, lista: lo.lista.filter((e) => !es(e)) });
  };
  return {
    esperar: (acto) => {
      const n = lo.actos + 1;
      const fallo = () => quitar((e) => e.n === n);
      let reloj = setTimeout(fallo, ESPERA_MS);
      poner({ lista: [...lo.lista, { ...acto, n }], actos: n });
      return {
        fallo,
        guardado: () => {
          clearTimeout(reloj);
          if (!lo.lista.some((e) => e.n === n))
            poner({ ...lo, lista: [...lo.lista, { ...acto, n }] });
          reloj = setTimeout(fallo, ESPERA_MS);
        },
      };
    },
    olvidarHecho: (id) => quitar((e) => e.acto === "hecho" && e.id === id),
    ver: () => lo,
    suscribir: (f) => {
      oyen.add(f);
      return () => oyen.delete(f);
    },
  };
}
export const useCrearEsperados = () => useState(crearEsperados)[0];
export const useLoEsperado = (e: Esperados) => useSyncExternalStore(e.suscribir, e.ver, e.ver);

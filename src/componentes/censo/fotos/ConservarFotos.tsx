"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { bajarAdjunto, bajarDe, registrarApertura } from "./direcciones";
import { crearMemoria, type MemoriaDeFotos } from "./memoria";

const Contexto = createContext<{ clave: string; memoria: MemoriaDeFotos } | null>(null);

const nueva = () => crearMemoria({ bajar: bajarAdjunto, bajarDe, registrar: registrarApertura });

/**
 * La ficha de UN paciente conserva en memoria las fotos que se abren en ella (memoria.ts). `clave` es
 * su internamiento: al cambiar, empieza otra vacía y la anterior se suelta.
 */
export function ConservarFotos({ clave, children }: { clave: string; children: ReactNode }) {
  const [actual, setActual] = useState(() => ({ clave, memoria: nueva() }));
  let deEste = actual;
  if (actual.clave !== clave) {
    deEste = { clave, memoria: nueva() };
    setActual(deEste);
  }
  const { memoria } = deEste;
  useEffect(() => {
    window.addEventListener("pagehide", memoria.soltar);
    return () => {
      window.removeEventListener("pagehide", memoria.soltar);
      memoria.soltar();
    };
  }, [memoria]);
  return <Contexto.Provider value={deEste}>{children}</Contexto.Provider>;
}

/** Cómo se abre un archivo aquí: con la memoria de la ficha o, fuera de ella, bajándolo cada vez. */
export function useAbrirArchivo(): (archivoId: string) => Promise<Blob> {
  return useContext(Contexto)?.memoria.blob ?? bajarAdjunto;
}

/** La memoria de la ficha y de qué internamiento es (null fuera de una ficha). */
export const useMemoriaDeFicha = () => useContext(Contexto);

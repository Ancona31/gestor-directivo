"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { bajarAdjunto, registrarApertura } from "./direcciones";
import { crearMemoria, type MemoriaDeFotos } from "./memoria";

const Contexto = createContext<MemoriaDeFotos | null>(null);

const nueva = () => crearMemoria({ bajar: bajarAdjunto, registrar: registrarApertura });

/**
 * La ficha de UN paciente conserva en memoria las fotos que se abren en ella (memoria.ts). `clave` es
 * su internamiento: al cambiar, empieza otra vacía y la anterior se suelta.
 */
export function ConservarFotos({ clave, children }: { clave: string; children: ReactNode }) {
  const [actual, setActual] = useState(() => ({ clave, memoria: nueva() }));
  let { memoria } = actual;
  if (actual.clave !== clave) {
    memoria = nueva();
    setActual({ clave, memoria });
  }
  useEffect(() => {
    window.addEventListener("pagehide", memoria.soltar);
    return () => {
      window.removeEventListener("pagehide", memoria.soltar);
      memoria.soltar();
    };
  }, [memoria]);
  return <Contexto.Provider value={memoria}>{children}</Contexto.Provider>;
}

/** Cómo se abre un archivo aquí: con la memoria de la ficha o, fuera de ella, bajándolo cada vez. */
export function useAbrirArchivo(): (archivoId: string) => Promise<Blob> {
  return useContext(Contexto)?.blob ?? bajarAdjunto;
}

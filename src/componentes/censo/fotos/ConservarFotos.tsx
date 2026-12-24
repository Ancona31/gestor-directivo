"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { bajarAdjunto, bajarDe, registrarApertura } from "./direcciones";
import { crearMemoria, type MemoriaDeFotos } from "./memoria";
import { crearMiniaturas, type CajaDeMiniaturas } from "./miniaturas";
import { ContextoMiniaturas } from "./useMiniatura";

interface FotosDeFicha {
  /** El internamiento al que pertenecen. */
  clave: string;
  memoria: MemoriaDeFotos;
  miniaturas: CajaDeMiniaturas;
}

const Contexto = createContext<FotosDeFicha | null>(null);

const nuevas = (clave: string): FotosDeFicha => ({
  clave,
  memoria: crearMemoria({ bajar: bajarAdjunto, bajarDe, registrar: registrarApertura }),
  miniaturas: crearMiniaturas(),
});

/**
 * La ficha de UN paciente conserva en memoria las fotos que se abren en ella (memoria.ts). `clave` es
 * su internamiento: al cambiar, empieza otra vacía y la anterior se suelta.
 */
export function ConservarFotos({ clave, children }: { clave: string; children: ReactNode }) {
  const [actual, setActual] = useState(() => nuevas(clave));
  let deEste = actual;
  if (actual.clave !== clave) {
    deEste = nuevas(clave);
    setActual(deEste);
  }
  useEffect(() => {
    const soltar = () => {
      deEste.memoria.soltar();
      deEste.miniaturas.soltar();
    };
    window.addEventListener("pagehide", soltar);
    return () => {
      window.removeEventListener("pagehide", soltar);
      soltar();
    };
  }, [deEste]);
  return (
    <Contexto.Provider value={deEste}>
      <ContextoMiniaturas.Provider value={deEste.miniaturas}>
        {children}
      </ContextoMiniaturas.Provider>
    </Contexto.Provider>
  );
}

/** Cómo se abre un archivo aquí: con la memoria de la ficha o, fuera de ella, bajándolo cada vez. */
export function useAbrirArchivo(): (archivoId: string) => Promise<Blob> {
  return useContext(Contexto)?.memoria.blob ?? bajarAdjunto;
}

/** Lo que la ficha guarda en memoria y de qué internamiento es (null fuera de una ficha). */
export const useFotosDeFicha = () => useContext(Contexto);

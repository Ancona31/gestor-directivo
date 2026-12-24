"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { FallaDeLectura } from "@/lib/navegacion/leer-api";
import { alCerrarseLaSesion, SESION_CERRADA } from "@/lib/navegacion/sesion-cerrada";
import { bajarAdjunto, bajarDe, registrarApertura } from "./direcciones";
import { crearMemoria, type MemoriaDeFotos } from "./memoria";
import { crearMiniaturas, type CajaDeMiniaturas } from "./miniaturas";
import { ContextoMiniaturas } from "./useMiniatura";

interface FotosDeFicha {
  /** El internamiento al que pertenecen. */
  clave: string;
  memoria: MemoriaDeFotos;
  miniaturas: CajaDeMiniaturas;
  /** La sesión se cerró con la ficha abierta: vacía, y sin pedir nada hasta que algo se vuelva a leer. */
  cerrada: boolean;
}

const Contexto = createContext<(FotosDeFicha & { reabrir: () => void }) | null>(null);

const nuevas = (clave: string): FotosDeFicha => ({
  clave,
  memoria: crearMemoria({ bajar: bajarAdjunto, bajarDe, registrar: registrarApertura }),
  miniaturas: crearMiniaturas(),
  cerrada: false,
});

const terminada = () => Promise.reject(new FallaDeLectura(SESION_CERRADA, true));
const cerradas = (clave: string): FotosDeFicha => ({
  clave,
  memoria: { blob: () => terminada(), sembrar: () => undefined, soltar: () => undefined },
  miniaturas: { ver: terminada, sembrar: () => undefined, soltar: () => undefined },
  cerrada: true,
});

/**
 * La ficha de UN paciente conserva en memoria las fotos que se abren en ella (memoria.ts). `clave` es
 * su internamiento: al cambiar, empieza otra vacía y la anterior se suelta. Si la sesión se bloquea,
 * termina o cambia de persona, se suelta todo, también lo que está a la vista.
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
    const dejarDeOir = alCerrarseLaSesion(() => setActual(cerradas(deEste.clave)));
    window.addEventListener("pagehide", soltar);
    return () => {
      dejarDeOir();
      window.removeEventListener("pagehide", soltar);
      soltar();
    };
  }, [deEste]);
  const valor = useMemo(
    () => ({ ...deEste, reabrir: () => setActual(nuevas(deEste.clave)) }),
    [deEste],
  );
  return (
    <Contexto.Provider value={valor}>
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

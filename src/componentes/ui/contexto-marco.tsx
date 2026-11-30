"use client";

import { createContext, useContext, type ReactNode } from "react";

export interface ContextoMarco {
  /**
   * Escritorio con barra superior (Inicio y selector de bloques, solo el jefe): la barra de la
   * Pantalla deja de ser fija en escritorio para no apilar dos barras con vidrio.
   */
  conBarraSuperior: boolean;
  /** Teléfono del jefe: píldora de bloque que va a la izquierda de la barra de la Pantalla. */
  pildoraTelefono: ReactNode;
}

const Contexto = createContext<ContextoMarco>({ conBarraSuperior: false, pildoraTelefono: null });

/** Lo pone el marco de navegación por bloques; Pantalla lo lee. Fuera de él, valores neutros. */
export function ProveedorMarco({ valor, children }: { valor: ContextoMarco; children: ReactNode }) {
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useMarco(): ContextoMarco {
  return useContext(Contexto);
}

/** La píldora de bloque del teléfono, para pantallas que no usan Pantalla (el tablero). */
export function PildoraDelMarco() {
  return <>{useMarco().pildoraTelefono}</>;
}

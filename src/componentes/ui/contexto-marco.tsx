"use client";

import { createContext, useContext, type ReactNode } from "react";
import { conPildora } from "@/lib/navegacion/barra-modulos";

export interface ContextoMarco {
  /**
   * Escritorio con barra superior (Inicio y selector de bloques, solo el jefe): la barra de la
   * Pantalla deja de ser fija en escritorio para no apilar dos barras con vidrio.
   */
  conBarraSuperior: boolean;
  /**
   * Teléfono: aquí está la píldora de módulos. La pinta el layout, fija a la ventana y siempre en el
   * mismo lugar; la pantalla solo le deja su hueco (`HuecoDePildora`).
   */
  pildoraTelefono: boolean;
  /**
   * Padre lógico de la pantalla (sale de su ruta): la Pantalla pinta «‹ Padre» cuando no trae su
   * propio `volver`. En la app instalada no hay botón atrás del navegador.
   */
  volver?: { href: string; etiqueta: string; soloTelefono?: boolean } | null;
}

const Contexto = createContext<ContextoMarco>({
  conBarraSuperior: false,
  pildoraTelefono: false,
  volver: null,
});

/**
 * ¿Quien mira tiene jefatura? Lo da el layout y no se borra al cambiar de pantalla: mientras una
 * carga, su espera ya deja el mismo espacio que la pantalla lista. null: todavía no se sabe.
 */
export const ContextoJefatura = createContext<boolean | null>(null);

/** Lo pone el marco de navegación por bloques; Pantalla lo lee. Fuera de él, valores neutros. */
export function ProveedorMarco({
  esJefe,
  pildora,
  volver,
  children,
}: {
  /** Lo que la pantalla sabe de quien mira; null mientras carga. */
  esJefe: boolean | null;
  /** Quién ve la píldora en esta ruta (`pildoraDeRuta`). */
  pildora: "todos" | "jefe" | null;
  volver: ContextoMarco["volver"];
  children: ReactNode;
}) {
  const conocida = useContext(ContextoJefatura);
  const jefatura = esJefe ?? conocida;
  return (
    <Contexto.Provider
      value={{
        conBarraSuperior: jefatura === true,
        pildoraTelefono: conPildora(pildora, jefatura),
        volver,
      }}
    >
      {children}
    </Contexto.Provider>
  );
}

export function useMarco(): ContextoMarco {
  return useContext(Contexto);
}

/** El lugar de la píldora de módulos en la barra de una pantalla del teléfono (globals.css). */
export function HuecoDePildora() {
  return useMarco().pildoraTelefono ? (
    <span aria-hidden="true" data-hueco-pildora="" className="md:hidden" />
  ) : null;
}

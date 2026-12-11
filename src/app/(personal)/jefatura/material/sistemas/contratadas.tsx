"use client";

import { createContext, useContext, type ReactNode } from "react";
import {
  mapaContratadas,
  type ClaveContratada,
  type MapaContratadas,
  type RepartoSistema,
} from "@/lib/material/contratos";

interface QuienLoTrae {
  /** Quién trae cada clave hoy (solo las contratadas). */
  mapa: MapaContratadas;
  /** Por sistema guardado: sus proveedores y cuántos renglones sin contrato. */
  repartos: Record<string, RepartoSistema>;
  /** ¿Hay algún contrato cargado? Sin ninguno, se dice «Sin contrato cargado». */
  hay: boolean;
}

const Contexto = createContext<QuienLoTrae>({ mapa: new Map(), repartos: {}, hay: false });

/**
 * «Este año lo trae…» en Sistemas de osteosíntesis (maqueta material-configuracion.html): quién
 * trae cada clave hoy, de Proveedores y contratos (app.claves_contratadas_material, 1026).
 */
export function ProveedorDeQuienLoTrae({
  contratadas,
  repartos,
  children,
}: {
  contratadas: readonly ClaveContratada[];
  repartos: Record<string, RepartoSistema>;
  children: ReactNode;
}) {
  return (
    <Contexto.Provider
      value={{ mapa: mapaContratadas(contratadas), repartos, hay: contratadas.length > 0 }}
    >
      {children}
    </Contexto.Provider>
  );
}

export const useQuienLoTrae = () => useContext(Contexto);

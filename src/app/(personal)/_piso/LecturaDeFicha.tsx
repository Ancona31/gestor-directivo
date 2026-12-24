"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useFotosDeFicha } from "@/componentes/censo/fotos/ConservarFotos";
import type { DatosDeFicha, ParteDeFicha } from "@/lib/dominio/censo/lectura-ficha";
import {
  crearLectorDeFicha,
  leerFichaPorRed,
  type EstadoDeFicha,
  type LectorDeFicha,
} from "./lector-de-ficha";

const Contexto = createContext<LectorDeFicha | null>(null);

/**
 * Envuelve la ficha: sus partes salen de una sola lectura (lector-de-ficha.ts). Las direcciones de las
 * placas y las miniaturas que vienen con ella van a la memoria de fotos de ESE internamiento (ConservarFotos).
 */
export function LecturaDeFicha({ children }: { children: ReactNode }) {
  const fotos = useFotosDeFicha();
  const [lector] = useState(() => crearLectorDeFicha(leerFichaPorRed));
  useEffect(() => {
    lector.entregarA((linea) => {
      if (!linea.ok || fotos?.clave !== linea.estancia) return;
      if (linea.direcciones) fotos.memoria.sembrar(linea.direcciones);
      if (linea.miniaturas) fotos.miniaturas.sembrar(linea.miniaturas);
    });
  }, [lector, fotos]);
  useEffect(() => lector.soltar, [lector]);
  return <Contexto.Provider value={lector}>{children}</Contexto.Provider>;
}

const VACIO: EstadoDeFicha = { estancia: null, partes: {} };

/**
 * Una parte de la ficha de ESTE paciente. Se vuelve a leer cuando cambia `clave` o con `recargar`; si
 * varias lo piden a la vez, van en un viaje. Mientras no sea lo de este paciente, `null`: nunca lo
 * del anterior. Con error se conserva lo que ya se veía.
 */
export function useParteDeFicha<K extends ParteDeFicha>(
  estanciaId: string,
  parte: K,
  clave: string,
): {
  valor: DatosDeFicha[K] | null;
  error: string | null;
  recargar: () => void;
} {
  const lector = useContext(Contexto);
  if (!lector) throw new Error("Falta LecturaDeFicha alrededor de la ficha");
  const estado = useSyncExternalStore(lector.suscribir, lector.leer, () => VACIO);
  useEffect(() => lector.seguir(estanciaId, parte, clave), [lector, estanciaId, parte, clave]);
  const recargar = useCallback(
    () => lector.releer(estanciaId, [parte]),
    [lector, estanciaId, parte],
  );
  const mia = estado.estancia === estanciaId ? estado.partes[parte] : undefined;
  return { valor: mia?.valor ?? null, error: mia?.error ?? null, recargar };
}

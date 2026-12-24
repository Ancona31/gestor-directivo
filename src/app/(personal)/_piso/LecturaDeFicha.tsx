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
import { alCerrarseLaSesion } from "@/lib/navegacion/sesion-cerrada";
import type { DatosDeFicha, ParteDeFicha } from "@/lib/dominio/censo/lectura-ficha";
import { useEnVivoDelPiso, useVersionEnVivo } from "./EnVivo";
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
      // La sesión volvió (se desbloqueó en otra pestaña): las fotos se piden otra vez.
      if (fotos.cerrada) return fotos.reabrir();
      if (linea.direcciones) fotos.memoria.sembrar(linea.direcciones);
      if (linea.miniaturas) fotos.miniaturas.sembrar(linea.miniaturas);
    });
  }, [lector, fotos]);
  useEffect(() => lector.soltar, [lector]);
  useEffect(() => alCerrarseLaSesion(lector.cerrar), [lector]);
  // Una parte que falló no se queda así: se reintenta al volver la red o a la pestaña, y cada rato.
  useEffect(() => {
    const alVolver = () => {
      if (document.visibilityState === "visible") lector.releerFallidas();
    };
    const reloj = window.setInterval(alVolver, REINTENTO_MS);
    window.addEventListener("online", alVolver);
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      window.clearInterval(reloj);
      window.removeEventListener("online", alVolver);
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [lector]);
  return <Contexto.Provider value={lector}>{children}</Contexto.Provider>;
}

/** Cada cuánto se reintenta sola una parte que falló. */
const REINTENTO_MS = 60_000;

const VACIO: EstadoDeFicha = { estancia: null, partes: {} };

/**
 * Una parte de la ficha de ESTE paciente. Se vuelve a leer cuando cambia `clave`, con `recargar` y, en
 * vivo, cuando alguien del servicio cambia algo de él (lo propio, solo si no está ya leído); si varias lo piden a la vez, van en un viaje. Mientras no sea lo de este paciente, `null`: nunca lo
 * del anterior. Con error se conserva lo que ya se veía.
 */
export function useParteDeFicha<K extends ParteDeFicha>(
  estanciaId: string,
  parte: K,
  clave: string,
  { enVivo = true }: { enVivo?: boolean } = {},
): {
  valor: DatosDeFicha[K] | null;
  error: string | null;
  recargar: () => void;
} {
  const lector = useContext(Contexto);
  if (!lector) throw new Error("Falta LecturaDeFicha alrededor de la ficha");
  const estado = useSyncExternalStore(lector.suscribir, lector.leer, () => VACIO);
  const vivo = useVersionEnVivo(estanciaId);
  const { leidoCon } = useEnVivoDelPiso();
  const version = enVivo ? vivo : 0;
  useEffect(
    () => lector.seguir(estanciaId, parte, clave, { version, leidoCon }),
    [lector, estanciaId, parte, clave, version, leidoCon],
  );
  const recargar = useCallback(
    () => lector.releer(estanciaId, [parte]),
    [lector, estanciaId, parte],
  );
  const mia = estado.estancia === estanciaId ? estado.partes[parte] : undefined;
  return { valor: mia?.valor ?? null, error: mia?.error ?? null, recargar };
}

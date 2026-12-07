"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { VERSIONES_INICIALES, versionDe } from "@/lib/en-vivo/aplicador";
import { SinConexionEnVivo } from "./SinConexionEnVivo";
import { useEnVivo, type EnVivo, type ModoEnVivo } from "./useEnVivo";

/**
 * «En vivo» en toda la app del piso (l1; Ángel, 6 dic: «la función de en tiempo real… la íbamos a
 * aplicar para toda la app»). UNA suscripción por pantalla, en su marco (`MarcoPiso` o el tablero
 * del jefe): censo, ficha, pase de visita, modo pendientes, Pendientes de hoy, Pendientes más
 * antiguos, Resumen de piso y el tablero. Las piezas lo leen con `useEnVivoDelPiso` y
 * `useVersionEnVivo`; nadie más abre otra.
 *
 * Fuera de un proveedor (pantallas que no se ponen al día solas) todo queda quieto: sin aviso ni
 * versiones que cambien.
 */
const QUIETO: EnVivo = { sinConexion: false, deOtros: new Map(), versiones: VERSIONES_INICIALES };
const Contexto = createContext<EnVivo>(QUIETO);

export interface OpcionesEnVivo {
  /** «cuidadoso» (por omisión) espera el momento seguro; «directo» es el del pase de visita. */
  modo?: ModoEnVivo;
  /** Quien mira: lo suyo (desde otro aparato) no se resalta. */
  yo?: string | null;
  /**
   * «Sin conexión en vivo» flotante, abajo al centro (por omisión). El pase lo pinta en su lugar.
   */
  indicador?: boolean;
}

export function ProveedorEnVivo({
  modo = "cuidadoso",
  yo = null,
  indicador = true,
  children,
}: OpcionesEnVivo & { children: ReactNode }) {
  const en = useEnVivo({ yo, modo });
  return (
    <Contexto.Provider value={en}>
      {children}
      {indicador ? (
        // Flota (no empuja nada) sobre la barra de pestañas del teléfono, sin tapar toques.
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+4.75rem)] z-30 flex justify-center lg:bottom-3">
          <SinConexionEnVivo visible={en.sinConexion} flotante />
        </div>
      ) : null}
    </Contexto.Provider>
  );
}

/** Lo del en vivo de esta pantalla (o todo quieto si no lo hay). */
export function useEnVivoDelPiso(): EnVivo {
  return useContext(Contexto);
}

/**
 * La versión de un paciente: súmala a las dependencias de una lectura aparte de la ficha y se
 * vuelve a leer cuando ESE paciente cambió (o llegó un «algo cambió» sin paciente).
 */
export function useVersionEnVivo(estancia: string | null | undefined): number {
  const { versiones } = useContext(Contexto);
  return useMemo(() => versionDe(versiones, estancia), [versiones, estancia]);
}

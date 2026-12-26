"use client";

import { createContext, useContext, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { fechaEnZona } from "@/lib/dominio/fechas";
import { ahoraDelServidor, ponerHoraDelServidor } from "@/lib/dominio/reloj";

export interface Reloj {
  /** Ahora, según el servidor. Se pide al tocar o al pintar; no se guarda. */
  ahora: () => Date;
  /** Zona IANA del hospital (la manda la base); null: la de fábrica. */
  zona: string | null;
  /** El día de hoy (AAAA-MM-DD) en el hospital. Cambia solo a la medianoche. */
  hoy: string;
}

const Contexto = createContext<Pick<Reloj, "zona" | "hoy"> | null>(null);

/** Cada cuánto se mira si ya cambió el día con la pantalla abierta. */
const REVISION_MS = 15_000;

function suscribir(revisar: () => void) {
  const t = window.setInterval(revisar, REVISION_MS);
  document.addEventListener("visibilitychange", revisar);
  window.addEventListener("focus", revisar);
  return () => {
    window.clearInterval(t);
    document.removeEventListener("visibilitychange", revisar);
    window.removeEventListener("focus", revisar);
  };
}

/**
 * La hora del servidor y la zona del hospital para lo que decide un día («Hoy», «Ayer», «Antier»…).
 * Lo pone la página con lo que ya leyó: `generadoEn` y `zonaHoraria` del censo.
 */
export function ProveedorReloj({
  instante,
  zona,
  children,
}: {
  /** Hora del servidor en la lectura (ISO). */
  instante: string;
  zona: string | null;
  children: ReactNode;
}) {
  // Antes de pintar lo de adentro: el primer cuadro ya sale con la hora buena.
  useMemo(() => ponerHoraDelServidor(instante), [instante]);
  const hoy = useSyncExternalStore(
    suscribir,
    () => fechaEnZona(ahoraDelServidor(), zona),
    () => fechaEnZona(new Date(instante), zona),
  );
  const valor = useMemo(() => ({ zona, hoy }), [zona, hoy]);
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

/** El reloj del hospital. Quien lo usa se vuelve a pintar a la medianoche. */
export function useReloj(): Reloj {
  const c = useContext(Contexto);
  return useMemo(
    () => ({
      ahora: ahoraDelServidor,
      zona: c?.zona ?? null,
      hoy: c?.hoy ?? fechaEnZona(ahoraDelServidor(), null),
    }),
    [c],
  );
}

"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { MiServicioTelefono, type PropsMiServicioTelefono } from "./MiServicioTelefono";

/** Bajo 1000 px (teléfono, plegable abierto, tableta) va «Mi servicio» por bloques de S3. */
const CONSULTA = "(max-width: 999px)";
const suscribir = (cb: () => void) => {
  const q = window.matchMedia(CONSULTA);
  q.addEventListener("change", cb);
  return () => q.removeEventListener("change", cb);
};

/** ¿Pantalla de teléfono o plegable (< 1000 px)? En el servidor, no. */
export function useEsTelefonoMs(): boolean {
  return useSyncExternalStore(
    suscribir,
    () => window.matchMedia(CONSULTA).matches,
    () => false,
  );
}

/**
 * El punto de enganche de S3 en la ruta de «Mi servicio»: bajo el ancho de corte monta
 * `MiServicioTelefono`; arriba, lo que la página ponga (hoy, el tablero de escritorio). S6 lo
 * conecta en `MiServicio` (S1) al integrar.
 */
export function ConmutadorMiServicio({
  children,
  ...props
}: PropsMiServicioTelefono & { children: ReactNode }) {
  const angosto = useEsTelefonoMs();
  return angosto ? <MiServicioTelefono {...props} /> : <>{children}</>;
}

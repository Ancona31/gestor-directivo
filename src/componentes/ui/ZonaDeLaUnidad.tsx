"use client";

import { createContext, use, type ReactNode } from "react";

const Zona = createContext<string | Promise<string | null> | null>(null);

/**
 * La zona horaria (IANA) de la unidad de quien mira, para `useZona`. En las pantallas del personal,
 * la jefatura, la colegiada y el proveedor la pone su layout, con la de la sesión, sin esperarla:
 * nada se detiene por ella. Una muestra o una prueba la pone a mano.
 */
export function ZonaDeLaUnidad({
  zona,
  children,
}: {
  zona: string | Promise<string | null>;
  children: ReactNode;
}) {
  return <Zona value={zona}>{children}</Zona>;
}

/**
 * La zona de la unidad, para los ayudantes de `src/lib/dominio/fechas.ts`. Sin zona, falla: una hora
 * de otra zona se guardaría mal sin que nadie lo note.
 */
export function useZona(): string {
  const dada = use(Zona);
  const zona = dada && typeof dada === "object" ? use(dada) : dada;
  if (!zona) throw new Error("useZona: falta <ZonaDeLaUnidad> con la zona de la unidad");
  return zona;
}

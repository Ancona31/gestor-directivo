"use client";

import { createContext, use, useSyncExternalStore, type ReactNode } from "react";
import { useReloj } from "@/componentes/RelojDelHospital";
import type { Calendario, Capas, Mirada } from "@/lib/dominio/agenda-calendario";
import { paredEn } from "@/lib/dominio/fechas";
import { sumarDias } from "@/lib/dominio/quirofano/dia";
import type { Captura } from "./captura/useCaptura";

/** Lo que se abre al tocar: se guarda la referencia y el detalle se arma con lo último que se leyó. */
export type Elegido =
  | { tipo: "guardia" | "festivo" | "cirugias"; dia: string }
  | { tipo: "ausencia" | "sinVacaciones" | "cirugia"; id: string }
  | { tipo: "evento"; id: string; dia: string }
  | { tipo: "r1"; anio: number };

export const claveDe = (e: Elegido) =>
  [e.tipo, "id" in e ? e.id : "", "dia" in e ? e.dia : "", "anio" in e ? e.anio : ""].join("|");

export interface ContextoCalendario {
  calendario: Calendario;
  capas: Capas;
  mirada: Mirada;
  /** El periodo a la vista ya se leyó. */
  leido: boolean;
  abierto: string | null;
  abrir: (e: Elegido, ancla: HTMLElement) => void;
  verDia: (dia: string) => void;
  /** Solo el jefe o su suplente; nula, el calendario nada más enseña. */
  captura: Captura | null;
}

const Contexto = createContext<ContextoCalendario | null>(null);

export function ProveedorCalendario({
  valor,
  children,
}: {
  valor: ContextoCalendario;
  children: ReactNode;
}) {
  return <Contexto value={valor}>{children}</Contexto>;
}

export function useCalendario(): ContextoCalendario {
  const c = use(Contexto);
  if (!c) throw new Error("Falta <ProveedorCalendario>");
  return c;
}

const cadaRato = (avisar: () => void) => {
  const t = window.setInterval(avisar, 15_000);
  return () => window.clearInterval(t);
};

/**
 * El minuto de ahora dentro de un día quirúrgico: en la madrugada, el de ayer sigue corriendo
 * (01:00 → 1500). Nulo en otro día, en el servidor y al hidratar.
 */
export function useMinutoDe(dia: string): number | null {
  const { ahora, zona, hoy } = useReloj();
  const minuto = useSyncExternalStore(
    cadaRato,
    () => {
      if (!zona) return null;
      const pared = paredEn(ahora(), zona);
      return Number(pared.slice(11, 13)) * 60 + Number(pared.slice(14, 16));
    },
    () => null,
  );
  if (minuto === null) return null;
  if (dia === hoy) return minuto;
  return sumarDias(dia, 1) === hoy ? minuto + 1440 : null;
}

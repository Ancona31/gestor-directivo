"use client";

import { createContext, useContext, useSyncExternalStore } from "react";
import type { PacienteDelCenso } from "@/lib/datos/censo";
import type { PendienteAbierto } from "@/lib/dominio/censo";
import type { PacienteDeHoy } from "@/lib/dominio/pendientes-de-hoy";

/**
 * Cómo se acomoda la pantalla, por el ancho real (maqueta aprobada): celular hasta 640 px, iPad de
 * 641 a 1180 px y escritorio arriba de 1180 px. `horizontal`: hay ancho para los botones de
 * imprimir y compartir a la vista (≥ 1024 px, el mismo corte del encabezado compacto de Pantalla).
 * null en el servidor y al hidratar (no se adivina).
 */
export type Disposicion = "celular" | "ipad" | "escritorio";

const CELULAR = "(max-width: 640px)";
const IPAD = "(max-width: 1180px)";
const HORIZONTAL = "(min-width: 1024px)";

function suscribir(avisar: () => void) {
  const consultas = [CELULAR, IPAD, HORIZONTAL].map((q) => window.matchMedia(q));
  for (const c of consultas) c.addEventListener("change", avisar);
  return () => {
    for (const c of consultas) c.removeEventListener("change", avisar);
  };
}

function leer(): string {
  const d: Disposicion = window.matchMedia(CELULAR).matches
    ? "celular"
    : window.matchMedia(IPAD).matches
      ? "ipad"
      : "escritorio";
  return `${d}:${window.matchMedia(HORIZONTAL).matches ? "h" : "v"}`;
}

export function useDisposicion(): { disposicion: Disposicion; horizontal: boolean } | null {
  const v = useSyncExternalStore(suscribir, leer, () => null);
  if (!v) return null;
  const [d, o] = v.split(":");
  return { disposicion: d as Disposicion, horizontal: o === "h" };
}

/** El renglón vigente de un pedido abierto tal como lo trae el censo (para su acción). */
export type DelCenso = Map<string, { p: PacienteDelCenso; x: PendienteAbierto }>;

export interface ValorVista {
  fecha: string;
  zona: string | null;
  /** Hora de la lectura (para «desde hace…»). */
  generadoEn: string | undefined;
  yo: string | null;
  delCenso: DelCenso;
  /** El paciente en el censo: de ahí sale lo que tiene anotado (alergias, crónicas…). */
  censoDe: (estanciaId: string) => PacienteDelCenso | undefined;
  pacienteDe: (estanciaId: string) => PacienteDeHoy | undefined;
  /** «62 a · Fractura de radio distal izquierdo» (del censo), o null. */
  detalleDe: (estanciaId: string) => string | null;
  disposicion: Disposicion;
  /** El pendiente con su tarjeta abierta: uno a la vez. */
  abierta: string | null;
  abrir: (pendienteId: string | null) => void;
  /** Recién hechos que siguen un momento donde estaban (`useSeAsienta`). */
  enSuLugar: ReadonlySet<string>;
}

const Contexto = createContext<ValorVista | null>(null);
export const ProveedorVista = Contexto.Provider;

export function useVista(): ValorVista {
  const v = useContext(Contexto);
  if (!v) throw new Error("useVista fuera de <ProveedorVista>");
  return v;
}

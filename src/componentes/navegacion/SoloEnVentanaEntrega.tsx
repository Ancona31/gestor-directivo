"use client";

import type { ReactNode } from "react";
import type { VentanaEntrega } from "@/lib/dominio/entrega";
import { useEntregaAbierta } from "./ventana-entrega";

/**
 * Pinta `children` (un acceso a la entrega de guardia) solo de las 05:00 a la hora de corte del
 * servicio (ronda del 2 dic, punto 3); fuera de eso, `fuera` (nada por omisión). Para pantallas
 * del servidor (el tablero del jefe): la ventana viene ya leída o, sin ella, se pide.
 */
export function SoloEnVentanaEntrega({
  ventana,
  ahora,
  fuera = null,
  children,
}: {
  ventana?: VentanaEntrega | null;
  /** Instante de la lectura del servidor (el primer pintado coincide con el suyo). */
  ahora?: string | null;
  fuera?: ReactNode;
  children: ReactNode;
}) {
  return useEntregaAbierta(ventana, ahora) ? children : fuera;
}

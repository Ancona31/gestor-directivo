"use client";

/**
 * Arrastre de «Mi servicio» (contrato S0; lo construye S1b): ratón y dedo (pulsación larga 350 ms),
 * destinos válidos iluminados con `destinosValidos` y soltar → programar | mover | ordenarTurno.
 * El marcador deja la firma: sin arrastre activo y sin destinos.
 */
import type { LecturaMiServicio } from "@/lib/dominio/quirofano/mi-servicio/tipos";
import type { Destino } from "@/lib/dominio/quirofano/mi-servicio/destinos";

/** Qué se arrastra: una cirugía de la cola (ref) o un chip ya programado. */
export type OrigenArrastreMs =
  { tipo: "cola"; refId: string } | { tipo: "chip"; programacionId: string };

export interface ArrastreMs {
  propsArrastrable: (id: string) => Record<string, unknown>;
  propsDestino: (clave: string) => Record<string, unknown>;
  activo: OrigenArrastreMs | null;
  destinos: Map<string, Destino>;
}

export function useArrastreMs(o: {
  lectura: LecturaMiServicio | null;
  alSoltar: (origen: OrigenArrastreMs, destino: string) => void;
}): ArrastreMs {
  void o;
  return {
    propsArrastrable: (id) => ({ "data-ms-arrastrable": id }),
    propsDestino: (clave) => ({ "data-ms-espacio": clave }),
    activo: null,
    destinos: new Map(),
  };
}

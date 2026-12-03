/**
 * Renglones de lo que espera fecha (Resumen de piso, opción B del 2 dic): «Listos para programar» y
 * «Les falta algo». Los arma `src/lib/dominio/hoy/programacion.ts` con lo que ya trae el censo.
 *
 * Punto de enganche del bloque de Quirófano: `rutaProgramar` es adonde lleva un renglón. Hoy abre
 * la ficha en ese pendiente; cuando exista el bloque, abrirá la solicitud de quirófano (material,
 * sala) con el mismo pendiente.
 */
import { rutaFichaPendiente } from "./antiguos";

export interface RenglonProgramacion {
  pendienteId: string;
  estanciaId: string;
  cama: string | null;
  camaAjena: boolean;
  nombre: string;
  /** `CÓDIGO - Complemento`. */
  diagnostico: string;
  nacioEn: string;
  /** Desde cuándo le falta algo. */
  desde: string;
  /** Lo que le falta, resumido («Laboratorios vencidos… · Piel o infección en el sitio: …»). */
  falta: string;
  /** Algún pendiente de lo que lo detiene pasa del umbral de pendientes antiguos. */
  faltanteEnAlerta: boolean;
  /** Adónde lleva el renglón (enganche del bloque de Quirófano). */
  ruta: string;
}

/** Ruta del renglón. Hoy: la ficha en ese pendiente. Con Quirófano: su solicitud. */
export function rutaProgramar(r: { estancia_id: string; pendiente_id: string }): string {
  return rutaFichaPendiente(r);
}

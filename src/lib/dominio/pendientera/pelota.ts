/**
 * ¿Quién tiene la pelota de un pendiente? El modo solo propone lo que es NUESTRO (del piso): lo que
 * espera a otro servicio, a un estudio, al paciente o a la jefatura no es tarea de nadie del piso y
 * se cuenta aparte («esperan respuesta»).
 *
 * Interfaz pequeña a propósito: hoy se arma con lo que ya existe en foundation (la fase y la pelota
 * del hilo de la valoración viva, 0462). Cuando llegue la función pura de «quién tiene la pelota»
 * (rama v3), adoptarla es cambiar UNA línea: `export const pelotaDe = …` al final de este archivo.
 */
import type { PendienteDelPiso } from "./tipos";

export type DuenoPelota = "nosotros" | "otro_servicio" | "estudio" | "paciente" | "jefatura";

export interface Pelota {
  de: DuenoPelota;
  /** «Cardiología», «Ecocardiograma»… (si se sabe). */
  quien: string | null;
  /** Desde cuándo (si se sabe). */
  desde: string | null;
}

export type FuncionPelota = (p: Pick<PendienteDelPiso, "hilo" | "tiempo" | "tipo">) => Pelota;

const DE_HILO: Record<string, DuenoPelota> = {
  residente: "nosotros",
  interconsultante: "otro_servicio",
  estudio: "estudio",
  paciente: "paciente",
  jefatura: "jefatura",
};

/** Con lo de foundation: la valoración viva en espera o en la jefatura no es del piso. */
export function pelotaDeFoundation(p: Pick<PendienteDelPiso, "hilo" | "tiempo" | "tipo">): Pelota {
  const h = p.hilo;
  if (h && (h.fase === "espera" || h.fase === "jefatura")) {
    const de =
      h.fase === "jefatura" ? "jefatura" : (DE_HILO[h.pelota?.pelota ?? ""] ?? "otro_servicio");
    return { de, quien: h.pelota?.quien ?? null, desde: h.pelota?.desde ?? null };
  }
  return { de: "nosotros", quien: null, desde: null };
}

/** La función que usa el modo. Rama v3: `export const pelotaDe: FuncionPelota = pelotaDeV3;`. */
export const pelotaDe: FuncionPelota = pelotaDeFoundation;

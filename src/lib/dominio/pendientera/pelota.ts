/**
 * ¿Quién tiene la pelota de un pendiente? El modo solo propone lo que es NUESTRO (del piso): lo que
 * espera a otro servicio, a un estudio, al paciente o a la jefatura no es tarea de nadie del piso y
 * se cuenta aparte («esperan respuesta»).
 *
 * Interfaz pequeña a propósito: la decide la función pura de «quién tiene la pelota» de v3
 * (`pelotaDelPaciente`), la misma de la ficha, «Les falta algo» y el pase de visita.
 */
import type { PelotaHilo } from "../censo/hilo";
import { pelotaDelPaciente } from "../censo/pelota";
import type { PendienteDelPiso } from "./tipos";

export type DuenoPelota = "nosotros" | "otro_servicio" | "estudio" | "paciente" | "jefatura";

export interface Pelota {
  de: DuenoPelota;
  /** «Cardiología», «Ecocardiograma»… (si se sabe). */
  quien: string | null;
  /** Desde cuándo (si se sabe). */
  desde: string | null;
}

export type FuncionPelota = (
  p: Pick<PendienteDelPiso, "id" | "tipo" | "descripcion" | "nacioEn" | "hilo">,
) => Pelota;

/** Lo de v3 (`app.hilo_pelota`) en las palabras del modo. */
const DUENO: Record<PelotaHilo, DuenoPelota> = {
  residente: "nosotros",
  interconsultante: "otro_servicio",
  estudio: "estudio",
  paciente: "paciente",
  jefatura: "jefatura",
};

const NUESTRA: Pelota = { de: "nosotros", quien: null, desde: null };

/**
 * Con la función pura de v3 (`pelotaDelPaciente`, src/lib/dominio/censo/pelota.ts), sobre este
 * pendiente solo. La VPO/VPA viva (madre del hilo) es de quien diga su pelota: si no es nuestra, el
 * modo no la propone y la cuenta en «esperan respuesta». Lo demás del protocolo es del piso aunque
 * v3 diga «Esperando estudio» una vez pedido: ir a recabarlo es la tarea (el modo la deja al final
 * con su peso de «recabar»). Lo que cuelga del hilo cuenta en su madre: es del piso.
 */
export function pelotaDeV3(
  p: Pick<PendienteDelPiso, "id" | "tipo" | "descripcion" | "nacioEn" | "hilo">,
): Pelota {
  if (!p.hilo?.madre) return NUESTRA;
  // `ahora` solo sirve a los textos de v3, que aquí no se usan: la fecha del pendiente (puro).
  const r = pelotaDelPaciente(
    {
      pendientes: [
        {
          id: p.id,
          tipo: p.tipo,
          descripcion: p.descripcion,
          creado_en: p.nacioEn,
          nacio_en: p.nacioEn,
          solicitud: null,
          hilo: p.hilo,
        },
      ],
    },
    p.nacioEn,
  );
  if (!r) return NUESTRA;
  return { de: DUENO[r.pelota], quien: r.quien, desde: r.desde };
}

/** La función que usa el modo: la pelota de v3. */
export const pelotaDe: FuncionPelota = pelotaDeV3;

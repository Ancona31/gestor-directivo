import {
  modoDeRecorte,
  type ModoRecorte,
  type QueSeFotografia,
} from "@/lib/dominio/censo/recorte-fotos";
import type { PuntoProtocolo } from "./vigencias";

/**
 * Con qué modo abre el recorte de una foto en Quirófano (Ángel, 18 dic: «quiero todo como lo
 * tiene Piso: recorte en rectángulo y cuadrado y recorte en los 4 puntos para enderezar»).
 *
 * La regla NO se repite aquí: cada cosa que se fotografía en Quirófano se traduce a su equivalente
 * de Piso y decide `modoDeRecorte` (src/lib/dominio/censo/recorte-fotos.ts). Así, si Piso cambia el
 * modo de la VPO o de los documentos en papel, Quirófano lo sigue solo.
 *  - Puntos del protocolo de consulta externa: la VPO, la VPA y los laboratorios (papel).
 *  - La foto del acta firmada de la colegiada: un documento en papel.
 */
export type FotoDeQuirofano = PuntoProtocolo | "acta_colegiada";

const COMO_EN_PISO = {
  vpo: "vpo",
  vpa: "vpa",
  laboratorios: "labs_prequirurgicos",
  acta_colegiada: "documento",
} as const satisfies Record<FotoDeQuirofano, QueSeFotografia>;

/** Con qué modo abre el recorte de lo que se fotografía en Quirófano. */
export function modoDeRecorteQuirofano(que: FotoDeQuirofano): ModoRecorte {
  return modoDeRecorte(COMO_EN_PISO[que]);
}

/** Título del paso de recorte («Recortar la VPA»). */
export const TITULO_RECORTE: Record<FotoDeQuirofano, string> = {
  vpo: "Recortar la VPO",
  vpa: "Recortar la VPA",
  laboratorios: "Recortar los laboratorios",
  acta_colegiada: "Recortar el acta",
};

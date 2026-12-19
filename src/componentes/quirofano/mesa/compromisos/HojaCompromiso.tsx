import type { CirugiaMesa, LecturaMesa } from "@/lib/dominio/quirofano/mesa/tipos";

export interface PropsHojaCompromiso {
  /** null = compromiso «General» (solo desde la vista Compromisos). */
  cirugia: CirugiaMesa | null;
  lectura: LecturaMesa;
  alCerrar(): void;
}

/**
 * Levantar un compromiso (moderador): servicio de apoyo, persona opcional, texto y para cuándo.
 * Pendiente de P3 (mesa-plan.md §3.8): P0 deja el contrato de props compilando.
 */
export function HojaCompromiso(props: PropsHojaCompromiso) {
  void props;
  return null;
}

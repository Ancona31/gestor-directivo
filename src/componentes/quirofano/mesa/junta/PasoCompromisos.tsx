import type { LecturaMesa } from "@/lib/dominio/quirofano/mesa/tipos";

export interface PropsPasoCompromisos {
  lectura: LecturaMesa;
}

/**
 * Paso 4 del orden del día: compromisos de esta junta por servicio responsable.
 * Pendiente de P3 (mesa-plan.md §3.8): P0 deja el contrato de props compilando.
 */
export function PasoCompromisos(props: PropsPasoCompromisos) {
  void props;
  return null;
}

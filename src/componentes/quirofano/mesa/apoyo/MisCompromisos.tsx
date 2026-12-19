import type { LecturaMesa } from "@/lib/dominio/quirofano/mesa/tipos";

export interface PropsMisCompromisos {
  lectura: LecturaMesa | null;
}

/**
 * Servicio de apoyo: sus compromisos por fecha y «Ver la mesa» (lectura).
 * Pendiente de P2 (mesa-plan.md §3.8): P0 deja el contrato de props compilando.
 */
export function MisCompromisos(props: PropsMisCompromisos) {
  void props;
  return null;
}

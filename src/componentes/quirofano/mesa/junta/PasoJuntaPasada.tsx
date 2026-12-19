import type { LecturaMesa } from "@/lib/dominio/quirofano/mesa/tipos";

export interface PropsPasoJuntaPasada {
  lectura: LecturaMesa;
}

/**
 * Paso 1 del orden del día: compromisos de la junta anterior (cumplido / no cumplido).
 * Pendiente de P3 (mesa-plan.md §3.8): P0 deja el contrato de props compilando.
 */
export function PasoJuntaPasada(props: PropsPasoJuntaPasada) {
  void props;
  return null;
}

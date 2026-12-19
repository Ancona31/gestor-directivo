import type { LecturaMesa } from "@/lib/dominio/quirofano/mesa/tipos";

export interface PropsPasoCierre {
  lectura: LecturaMesa;
}

/**
 * Paso 5 del orden del día: resumen y «Cerrar la junta».
 * Pendiente de P4 (mesa-plan.md §3.8): P0 deja el contrato de props compilando.
 */
export function PasoCierre(props: PropsPasoCierre) {
  void props;
  return null;
}

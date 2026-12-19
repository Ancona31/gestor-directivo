import type { LecturaMesa } from "@/lib/dominio/quirofano/mesa/tipos";

export interface PropsBandejaPorAutorizar {
  lectura: LecturaMesa;
}

/**
 * Bandeja «Por autorizar» del moderador: Autorizar / No autorizar con motivo de un toque.
 * Pendiente de P4 (mesa-plan.md §3.8): P0 deja el contrato de props compilando.
 */
export function BandejaPorAutorizar(props: PropsBandejaPorAutorizar) {
  void props;
  return null;
}

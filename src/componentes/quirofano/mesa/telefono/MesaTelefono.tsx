import type { ItemCola, LecturaMesa } from "@/lib/dominio/quirofano/mesa/tipos";

export interface PropsMesaTelefono {
  lectura: LecturaMesa;
  cola: ItemCola[];
}

/**
 * El jefe en teléfono: pestañas «Lo mío», «Me piden» y «Espacios».
 * Pendiente de P2 (mesa-plan.md §3.8): P0 deja el contrato de props compilando.
 */
export function MesaTelefono(props: PropsMesaTelefono) {
  void props;
  return null;
}

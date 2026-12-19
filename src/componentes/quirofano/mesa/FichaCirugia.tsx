import type { CirugiaMesa, LecturaMesa } from "@/lib/dominio/quirofano/mesa/tipos";

export interface PropsFichaCirugia {
  cirugia: CirugiaMesa;
  lectura: LecturaMesa;
  alCerrar(): void;
}

/**
 * La ficha de una cirugía en la mesa (monta Requisitos, Compromiso y las decisiones).
 * Pendiente de P1 (mesa-plan.md §3.8): P0 deja el contrato de props compilando.
 */
export function FichaCirugia(props: PropsFichaCirugia) {
  void props;
  return null;
}

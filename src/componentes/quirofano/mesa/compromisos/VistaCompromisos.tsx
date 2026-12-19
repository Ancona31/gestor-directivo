import type { LecturaMesa } from "@/lib/dominio/quirofano/mesa/tipos";

export interface PropsVistaCompromisos {
  lectura: LecturaMesa;
}

/**
 * Vista «Compromisos»: filtros por servicio responsable y por servicio quirúrgico.
 * Pendiente de P3 (mesa-plan.md §3.8): P0 deja el contrato de props compilando.
 */
export function VistaCompromisos(props: PropsVistaCompromisos) {
  void props;
  return null;
}

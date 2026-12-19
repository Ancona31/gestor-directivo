import type { ProtocoloMesa, RefCirugia } from "@/lib/dominio/quirofano/mesa/tipos";

export interface PropsRequisitosCirugia {
  ref: RefCirugia;
  protocolo: ProtocoloMesa;
  version: number;
  compacto?: boolean;
}

/**
 * Requisitos de una cirugía: VPO, VPA, laboratorios (palomeables en servicios sin Piso), material y donación de hemocomponentes (Donadores 0 · 1 · 2, no bloquea).
 * Pendiente de P5 (mesa-plan.md §3.8): P0 deja el contrato de props compilando.
 */
export function RequisitosCirugia(props: PropsRequisitosCirugia) {
  void props;
  return null;
}

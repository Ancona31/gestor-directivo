import type { ItemCola, LecturaMesa } from "@/lib/dominio/quirofano/mesa/tipos";

export interface PropsMesa {
  lectura: LecturaMesa;
  cola: ItemCola[];
  vista: "semana" | "dia" | "mes" | "todos" | "compromisos";
  /** Día abierto en la vista Día («AAAA-MM-DD»). */
  dia?: string;
}

/**
 * La mesa de la colegiada: barra, vistas Semana/Día/Mes/Todos, cola, ficha y paneles.
 * Pendiente de P1 (mesa-plan.md §3.8): P0 deja el contrato de props compilando.
 */
export function Mesa(props: PropsMesa) {
  void props;
  return null;
}

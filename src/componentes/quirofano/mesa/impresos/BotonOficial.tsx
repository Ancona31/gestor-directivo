export interface PropsBotonOficial {
  /** Lunes de la semana («AAAA-MM-DD»). */
  lunes: string;
}

/**
 * Imprimir la programación oficial de la semana (moderador).
 * Pendiente de P4 (mesa-plan.md §3.8): P0 deja el contrato de props compilando.
 */
export function BotonOficial(props: PropsBotonOficial) {
  void props;
  return null;
}

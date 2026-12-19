export interface PropsHojaPresentes {
  cicloId: string;
  abierta: boolean;
  alCerrar(): void;
}

/**
 * Hoja de presentes: En la app, Quitar, Quitados, Del directorio y «Agregar persona nueva».
 * Pendiente de P3 (mesa-plan.md §3.8): P0 deja el contrato de props compilando.
 */
export function HojaPresentes(props: PropsHojaPresentes) {
  void props;
  return null;
}

/** Un renglón de las listas donde se elige al cirujano (`app.cirujano_para_elegir`, 1563). */
export interface CirujanoParaElegir {
  id: string;
  nombre: string;
  /** Solo del suplente de fuera: las fechas que suple. En las demás no se ofrece. */
  suple?: { desde: string; hasta: string }[];
}

/** Los que se ofrecen ese día («2026-12-27»). `actual`: el que ya la tiene se queda en la lista. */
export const cirujanosDelDia = <C extends CirujanoParaElegir>(
  todos: readonly C[],
  dia: string,
  actual: string | null = null,
): C[] =>
  todos.filter(
    (c) => !c.suple || c.id === actual || c.suple.some((x) => x.desde <= dia && dia <= x.hasta),
  );

/** Quien ya no se ofrece no cuenta como elegido: la pantalla lo vuelve a preguntar. */
export const conCirujanoDeLaLista = <F extends { cirujanoId: string | null }>(
  f: F,
  lista: readonly CirujanoParaElegir[],
): F =>
  !f.cirujanoId || lista.some((c) => c.id === f.cirujanoId) ? f : { ...f, cirujanoId: null };

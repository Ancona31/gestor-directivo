/** «cirugía, motivo y cirujano»: la conjunción cambia sola («y» → «e»). */
const lista = new Intl.ListFormat("es", { type: "conjunction" });

/** Lo que dice el botón de un formulario al que le falta algo; vacío = ya se puede guardar. */
export function textoFaltas(faltas: readonly string[]): string {
  return faltas.length ? `Falta: ${lista.format(faltas)}` : "";
}

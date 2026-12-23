/** «cirugía, motivo y cirujano»: la conjunción cambia sola («y» → «e»). */
const lista = new Intl.ListFormat("es", { type: "conjunction" });

/** Lo que dice el botón de un formulario al que le falta algo; vacío = ya se puede guardar.
 * `donde`: el paso en que se quedó pendiente. */
export function textoFaltas(faltas: readonly string[], donde?: string): string {
  if (!faltas.length) return "";
  return `Falta${donde ? ` en ${donde}` : ""}: ${lista.format(faltas)}`;
}

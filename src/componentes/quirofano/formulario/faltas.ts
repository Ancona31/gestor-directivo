/** «cirugía, motivo y cirujano»: la conjunción cambia sola («y» → «e»). */
const lista = new Intl.ListFormat("es", { type: "conjunction" });

/**
 * Lo que dice el botón de un formulario al que le falta algo; vacío = ya se puede guardar. Hasta dos
 * cosas se nombran; con más, cuántas son y cuál sigue (a esa lleva al tocarlo): nunca pasa de dos
 * renglones a 360 px. `donde`: el paso en que se quedaron, si no es el que se ve.
 */
export function textoFaltas(faltas: readonly string[], donde?: string): string {
  if (!faltas.length) return "";
  const en = donde ? ` en ${donde}` : "";
  if (faltas.length > 2) return `Faltan ${faltas.length}${en} · sigue: ${faltas[0]}`;
  return `Falta${en}: ${lista.format(faltas)}`;
}

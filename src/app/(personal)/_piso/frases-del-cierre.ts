/**
 * Las frases de un toque de «¿Quedó hecho?» (pendiente simple, `HojaOtro` en CicloPendiente.tsx).
 * Una frase que termina en «: » se completa escribiendo («No fue posible: …»).
 */
export const FRASES_OTRO = [
  "Hecho, sin novedad",
  "Se habló con el familiar",
  "No fue posible: ",
] as const;

/** Una frase a medias, por completar. */
export const esFraseACompletar = (f: string) => f.endsWith(": ");

/**
 * La frase que la nota trae, para marcarla en la lista. Una frase a completar sigue marcada
 * mientras la nota empiece con ella: antes se desmarcaba en cuanto se escribía el porqué (defecto
 * visto el 6 dic, docs/especificacion/origen/modales-ordenados.md).
 */
export function fraseDeLaNota(nota: string): string | null {
  return FRASES_OTRO.find((f) => (esFraseACompletar(f) ? nota.startsWith(f) : nota === f)) ?? null;
}

/** Lo que se ve en la lista: «No fue posible: …». */
export const textoDeFrase = (f: string) => f.replace(/: $/, ": …");

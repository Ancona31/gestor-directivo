/**
 * Cuánto se queda un aviso breve (milisegundos): lo de siempre o, si es largo, lo que toma leerlo, hasta 12 segundos.
 * Un médico ausente sin suplente (1506) no cabe en los 3 segundos de «Programada». Puro.
 */
export const duracionDeAviso = (minimo: number, ...textos: readonly (string | undefined)[]) =>
  Math.min(12000, Math.max(minimo, textos.filter(Boolean).join(" ").length * 70));

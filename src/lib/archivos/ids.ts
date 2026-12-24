const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const esUuid = (x: string | null | undefined): x is string => UUID.test(x ?? "");

/** Cuántos archivos caben en una petición de direcciones o de miniaturas. */
export const TOPE_ARCHIVOS_POR_PETICION = 24;

/** «a,b,c» de la dirección → ids sin repetir; null si falta, sobra o alguno no es un id. */
export function idsDeLista(texto: string | null): string[] | null {
  const ids = [...new Set((texto ?? "").split(",").filter(Boolean))];
  if (!ids.length || ids.length > TOPE_ARCHIVOS_POR_PETICION || !ids.every(esUuid)) return null;
  return ids;
}

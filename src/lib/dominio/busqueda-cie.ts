/**
 * Cuándo y cuánto espera un buscador de códigos CIE (diagnóstico de Piso y de Quirófano, operación
 * de Quirófano): la misma regla en todas las pantallas. Sin pantalla ni red.
 *
 *  - Texto: desde 3 letras (con 2 la base trae cientos de palabras y nada útil).
 *  - Lo que parece código (letra y dígito, «S7», o un dígito, «79»): desde 2.
 *  - Espera tras la última tecla: 120 ms. La búsqueda vieja se cancela al seguir escribiendo.
 */

/** Desde cuántas letras se busca un texto. */
export const MINIMO_TEXTO = 3;
/** Desde cuántos caracteres se busca algo que parece código. */
export const MINIMO_CODIGO = 2;
/** Lo más que se manda a la base. */
export const MAXIMO_BUSQUEDA = 120;
/** Espera tras la última tecla antes de buscar. */
export const ESPERA_BUSQUEDA_MS = 120;

/** «S72», «s7», «79.3»: empieza como un código CIE-10 (letra y dígito) o CIE-9 (dígito). */
export function pareceCodigo(texto: string): boolean {
  return /^([a-z]\d|\d)/i.test(texto.trim());
}

/** Lo que se busca, o null si todavía es muy corto para buscar. */
export function consultaBuscable(texto: string): string | null {
  const q = texto.trim().slice(0, MAXIMO_BUSQUEDA);
  return q.length >= (pareceCodigo(q) ? MINIMO_CODIGO : MINIMO_TEXTO) ? q : null;
}

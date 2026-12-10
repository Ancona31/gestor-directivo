/** Títulos que preceden al nombre en la plantilla («Dra. Nora Ficción Rey»). */
const TITULO = /^(dr|dra|enf)\.?$/i;

/**
 * Nombre corto para saludar (maqueta de Acceso: «Listo, Dra. Ficción»): con título, el título y el
 * primer apellido (la tercera palabra, o la segunda si no hay más); sin título, el nombre de pila.
 */
export function nombreCorto(nombre: string): string {
  const palabras = nombre.trim().split(/\s+/).filter(Boolean);
  if (palabras.length === 0) return "";
  if (TITULO.test(palabras[0]) && palabras.length > 1)
    return `${palabras[0]} ${palabras[2] ?? palabras[1]}`;
  return palabras[0];
}

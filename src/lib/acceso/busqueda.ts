/**
 * Búsqueda de nombre en la entrada y en la computadora del piso (0802, app.buscar_personas y
 * app.buscar_en_piso). Reglas puras, las mismas de la base (app.palabras_de_busqueda y
 * app.nombre_coincide): sin acentos ni mayúsculas, solo letras y números, hasta 5 palabras de
 * hasta 40 caracteres; cada palabra escrita es el inicio de una palabra del nombre (nombre o
 * apellido, en cualquier orden). Desde 3 letras; la base devuelve como mucho 6.
 *
 * Para no volver a preguntar por cada letra: si lo nuevo solo alarga un texto cuya respuesta
 * trajo menos de 6 coincidencias, esa respuesta ya tiene a TODOS los que coinciden con lo anterior
 * y lo nuevo solo puede quitar: se filtra aquí mismo.
 */

export const MINIMO_LETRAS = 3;
/** Lo más que devuelve la base (app.buscar_*: limit 6). */
export const MAXIMO_COINCIDENCIAS = 6;

function sinAcentos(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "");
}

/** Palabras de lo escrito, como app.palabras_de_busqueda. */
export function palabrasDeBusqueda(texto: string): string[] {
  return sinAcentos(texto.slice(0, 120).toLowerCase())
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .slice(0, 5)
    .map((p) => p.slice(0, 40));
}

/** Letras y números escritos (lo que cuenta para el mínimo de 3). */
export function letrasDe(texto: string): number {
  return palabrasDeBusqueda(texto).join("").length;
}

/** ¿Cada palabra buscada empieza alguna palabra del nombre? (app.nombre_coincide). */
export function nombreCoincide(nombre: string, palabras: readonly string[]): boolean {
  if (palabras.length === 0) return false;
  const delNombre = ` ${sinAcentos(nombre.toLowerCase()).replace(/[^a-z0-9]+/g, " ")}`;
  return palabras.every((p) => delNombre.includes(` ${p}`));
}

/** Lo escrito, normalizado para comparar si un texto alarga a otro. */
function forma(texto: string): string {
  return palabrasDeBusqueda(texto).join(" ");
}

export interface RespuestaPrevia<T> {
  texto: string;
  personas: readonly T[];
}

/**
 * Coincidencias de `texto` sin preguntar a la base, si se puede: la respuesta anterior trajo
 * menos de 6 y lo nuevo solo la alarga (más letras al final o una palabra más). Null si hay que
 * preguntar.
 */
export function filtrarSinPreguntar<T extends { nombre: string }>(
  previa: RespuestaPrevia<T> | null,
  texto: string,
): T[] | null {
  if (!previa || previa.personas.length >= MAXIMO_COINCIDENCIAS) return null;
  const antes = forma(previa.texto);
  const ahora = forma(texto);
  if (letrasDe(previa.texto) < MINIMO_LETRAS || !ahora.startsWith(antes)) return null;
  // Con 5 palabras o 40 letras la base ya recortó lo escrito: lo nuevo no se puede comparar.
  const palabras = palabrasDeBusqueda(texto);
  if (palabrasDeBusqueda(previa.texto).length >= 5 || palabras.some((p) => p.length >= 40))
    return null;
  return previa.personas.filter((p) => nombreCoincide(p.nombre, palabras));
}

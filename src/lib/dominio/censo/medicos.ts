/**
 * Médico tratante por apellido (ronda de correcciones del 2 dic, punto 10): en el censo se lee
 * «Dra. Cámara», no el nombre completo. Si dos médicos comparten el apellido paterno, a los dos se
 * les agrega el segundo apellido («Dr. Cámara Pérez» y «Dra. Cámara Ruiz»).
 *
 * La base guarda un solo texto (`personal.nombre_completo`, p. ej. «Dra. Ana Cámara Ruiz»), así
 * que el apellido se deduce como lo lee una persona: tras el tratamiento, con tres palabras o más
 * los dos últimos son paterno y materno; con dos, el último es el paterno. Las partículas («de»,
 * «de la», «del», «y»…) van con el apellido que sigue («Dr. Juan de la Cruz Pérez» → «de la
 * Cruz»). Sin tratamiento escrito, no se inventa: sale el apellido solo.
 *
 * Puro: lo usan la pantalla y el impreso con la misma lista de médicos (los del censo), así que
 * los dos dicen lo mismo.
 */

const TRATAMIENTO = /^(Dra?\.?|Dr\.?)\s+/i;
const PARTICULAS = new Set(["de", "del", "la", "las", "los", "y", "van", "von", "da", "di"]);

export interface PartesNombre {
  /** «Dr.» o «Dra.» tal como viene escrito (normalizado con punto); null si no trae. */
  tratamiento: string | null;
  paterno: string | null;
  materno: string | null;
}

/** Junta hacia atrás las partículas que preceden a la palabra `i` («de la» + «Cruz»). */
function conParticulas(palabras: readonly string[], i: number): { texto: string; desde: number } {
  let desde = i;
  while (desde > 1 && PARTICULAS.has(palabras[desde - 1].toLowerCase())) desde--;
  return { texto: palabras.slice(desde, i + 1).join(" "), desde };
}

export function partesNombre(nombreCompleto: string | null | undefined): PartesNombre {
  const limpio = (nombreCompleto ?? "").trim().replace(/\s+/g, " ");
  if (!limpio) return { tratamiento: null, paterno: null, materno: null };
  const m = TRATAMIENTO.exec(limpio);
  const tratamiento = m ? (/^dra/i.test(m[1]) ? "Dra." : "Dr.") : null;
  const palabras = (m ? limpio.slice(m[0].length) : limpio).split(" ").filter(Boolean);
  if (palabras.length === 0) return { tratamiento, paterno: null, materno: null };
  if (palabras.length === 1) return { tratamiento, paterno: palabras[0], materno: null };
  if (palabras.length === 2) return { tratamiento, paterno: palabras[1], materno: null };
  const materno = conParticulas(palabras, palabras.length - 1);
  // Si las partículas del materno se comieron todo, no hay paterno aparte.
  if (materno.desde <= 1) return { tratamiento, paterno: materno.texto, materno: null };
  const paterno = conParticulas(palabras, materno.desde - 1);
  return { tratamiento, paterno: paterno.texto, materno: materno.texto };
}

function corto(p: PartesNombre, conMaterno: boolean, original: string): string {
  if (!p.paterno) return original;
  const apellido = conMaterno && p.materno ? `${p.paterno} ${p.materno}` : p.paterno;
  return p.tratamiento ? `${p.tratamiento} ${apellido}` : apellido;
}

const clave = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * Nombre corto de cada médico de la lista: `Map<nombre completo, «Dra. Cámara»>`. Si el paterno se
 * repite entre médicos distintos, todos los que lo comparten llevan también el materno.
 */
export function nombresCortosMedicos(
  nombres: Iterable<string | null | undefined>,
): Map<string, string> {
  const unicos = [...new Set([...nombres].filter((n): n is string => !!n && !!n.trim()))];
  const partes = new Map(unicos.map((n) => [n, partesNombre(n)]));
  const porPaterno = new Map<string, number>();
  for (const p of partes.values()) {
    if (p.paterno) porPaterno.set(clave(p.paterno), (porPaterno.get(clave(p.paterno)) ?? 0) + 1);
  }
  const salida = new Map<string, string>();
  for (const [n, p] of partes) {
    const repetido = !!p.paterno && (porPaterno.get(clave(p.paterno)) ?? 0) > 1;
    salida.set(n, corto(p, repetido, n));
  }
  return salida;
}

/** El corto de un nombre según el mapa (o el nombre tal cual si no está). */
export function medicoCorto(
  cortos: ReadonlyMap<string, string>,
  nombre: string | null | undefined,
): string | null {
  if (!nombre) return null;
  return cortos.get(nombre) ?? nombre;
}

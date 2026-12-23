/**
 * Lo que la descripción del catálogo nacional dice de las medidas de una clave: de cuánto a cuánto va
 * su longitud, su diámetro y su número de orificios. Una clave suele cubrir muchas medidas
 * («Diámetro de 1.0 mm a 2.5 mm y Longitud de 100.0 mm a 350.0 mm»), así que sale del texto, sin
 * inteligencia artificial. Sirve para avisar —nunca bloquear— cuando una medida no cuadra: al fijarla
 * en un sistema y, después, al anotar lo usado en el cierre.
 *
 * Solo cuenta la medida de la PIEZA: «para tornillos de 3.5 mm de diámetro» no es el diámetro de la
 * placa, ni «longitud de rosca» o «longitud de la hoja» la longitud del implante. Lo que no se
 * entiende da null, y entonces no se avisa.
 */

export interface Rango {
  min: number;
  max: number;
  unidad: "mm" | "orificios";
}

export type Magnitud = "longitud" | "diametro" | "orificios";
export type Rangos = Record<Magnitud, Rango | null>;

// ── Lectura de números ───────────────────────────────────────────────────────────────────────────
const NUM = String.raw`\d+(?:\.\d+){0,2}`; // el cuadro trae erratas como «46.0.0 mm»
const MED = String.raw`(?:de:?\s*)?${NUM}(?:\s*(?:mm|cm|m)\b)?`;
/** «de 100.0 mm a 350.0 mm», «8 mm y 10 mm», «300 mm, 320 mm y de 340 mm a 420 mm», «30 mm». */
const SERIE = String.raw`${MED}(?:\s*(?:,|\ba\b|\bhasta\b|\by\b|\bo\b|ó)\s*${MED})*`;
/** Antes de «de diámetro» o «de longitud»: un rango o hasta dos valores (sin arrastrar comas). */
const PAR = String.raw`${MED}(?:\s*(?:\ba\b|\bhasta\b|\by\b|\bo\b|ó)\s*${MED})?`;

function valores(texto: string, unidad: Rango["unidad"]): Rango | null {
  const hallados = [...texto.matchAll(new RegExp(`(${NUM})(?:\\s*(mm|cm|m)\\b)?`, "g"))];
  if (!hallados.length) return null;
  // «de 10 a 25 cm»: la unidad del final vale para los que no la traen.
  const ultima = hallados.findLast((h) => h[2])?.[2] ?? "mm";
  const n: number[] = [];
  for (const h of hallados) {
    const u = h[2] ?? ultima;
    if (unidad === "mm" && u === "m") return null; // mangueras de 2 m y erratas «150 m»
    n.push(parseFloat(h[1]) * (unidad === "mm" && u === "cm" ? 10 : 1));
  }
  const [min, max] = [Math.min(...n), Math.max(...n)];
  return Number.isFinite(min) && max > 0 ? { min, max, unidad } : null;
}

const limpia = (t: string) => t.toLowerCase().replace(/\s+/g, " ");

/** ¿El trozo previo habla de otra pieza («para tornillos de…») o de una parte («rosca de…»)? */
const DE_OTRA_PIEZA =
  /(?:para (?:el |la |los |las )?(?:tornillos?|gu[ií]as?|brocas?|v[aá]stagos?)|orificios?|cabeza|interno|\brosca\b|filos?|fresa[^.,]*)[^,.;:]*$/;

function busca(d: string, adelante: RegExp, atras: RegExp): Rango | null {
  const opciones: { lugar: number; rango: Rango }[] = [];
  for (const patron of [adelante, atras])
    for (const m of d.matchAll(patron)) {
      if (patron === atras && DE_OTRA_PIEZA.test(d.slice(0, m.index))) continue;
      const rango = valores(m[1], "mm");
      if (rango) {
        opciones.push({ lugar: m.index, rango });
        break;
      }
    }
  return opciones.sort((a, b) => a.lugar - b.lugar)[0]?.rango ?? null;
}

const LONGITUD_ADELANTE = new RegExp(
  String.raw`\blongitud(?:es)?(?: total)?\s*:?\s*(${SERIE})`,
  "g",
);
const LONGITUD_ATRAS = new RegExp(String.raw`(${PAR}) de (?:longitud|largo)\b`, "g");
const DIAMETRO_ADELANTE = new RegExp(
  String.raw`\bdi[aá]metros?(?: (?:externo|distal|femoral|sin expandir|sin expansi[oó]n|de la rosca))?\s*[:,]?\s*(${SERIE})`,
  "g",
);
const DIAMETRO_ATRAS = new RegExp(String.raw`(${PAR})(?: de)? di[aá]metro(?! interno)\b`, "g");
const ORIFICIOS = [
  /(?:n[uú]mero de orificios|agujeros|orificios en el v[aá]stago)\s*:?\s*(?:de\s*)?(\d+(?:\s*(?:a|y|o|ó|,)\s*\d+)*)/,
  /\b(\d+ a \d+) orificios\b/,
  /\bcon (\d+) orificios de compresi[oó]n\b/,
];

/** De cuánto a cuánto va la longitud de la pieza, en mm. */
export function rangoDeLongitud(descripcion: string | null | undefined): Rango | null {
  return busca(limpia(descripcion ?? ""), LONGITUD_ADELANTE, LONGITUD_ATRAS);
}

/** De cuánto a cuánto va el diámetro (calibre) de la pieza, en mm. */
export function rangoDeDiametro(descripcion: string | null | undefined): Rango | null {
  return busca(limpia(descripcion ?? ""), DIAMETRO_ADELANTE, DIAMETRO_ATRAS);
}

/** De cuántos a cuántos orificios trae la placa. */
export function rangoDeOrificios(descripcion: string | null | undefined): Rango | null {
  const d = limpia(descripcion ?? "");
  for (const patron of ORIFICIOS) {
    const m = patron.exec(d);
    if (m) return valores(m[1], "orificios");
  }
  return null;
}

export function rangosDe(descripcion: string | null | undefined): Rangos {
  return {
    longitud: rangoDeLongitud(descripcion),
    diametro: rangoDeDiametro(descripcion),
    orificios: rangoDeOrificios(descripcion),
  };
}

// ── La medida que se fija en un renglón ──────────────────────────────────────────────────────────
const NOMBRE_MAGNITUD: Record<Magnitud, string> = {
  longitud: "mm de largo",
  diametro: "mm de diámetro",
  orificios: "orificios",
};

export interface MedidaDeClave {
  magnitud: Magnitud;
  rango: Rango;
  /** «1 a 2.5 mm de diámetro», «4 a 12 orificios». */
  texto: string;
}

/**
 * La medida que distingue a una pieza de otra con la misma clave: el diámetro si la clave trae
 * varios (clavos Kirschner), si no los orificios (placas) o la longitud (tornillos). null si la
 * clave tiene una sola medida o no la dice.
 */
export function medidaDeClave(descripcion: string | null | undefined): MedidaDeClave | null {
  const r = rangosDe(descripcion);
  for (const magnitud of ["diametro", "orificios", "longitud"] as const) {
    const rango = r[magnitud];
    if (rango && rango.max > rango.min)
      return {
        magnitud,
        rango,
        texto: `${rango.min} a ${rango.max} ${NOMBRE_MAGNITUD[magnitud]}`,
      };
  }
  return null;
}

/** «2.0» → «2.0 mm»; «6» en una placa → «6 orificios». Lo demás queda como se escribió. */
export function medidaConUnidad(medida: string, descripcion: string | null | undefined): string {
  const t = medida.replace(/\s+/g, " ").trim();
  if (!/^\d+([.,]\d+)?$/.test(t)) return t;
  if (medidaDeClave(descripcion)?.magnitud === "orificios")
    return `${t} ${t === "1" ? "orificio" : "orificios"}`;
  return `${t.replace(",", ".")} mm`;
}

/**
 * Aviso (no bloqueo) si la medida escrita se sale de lo que el catálogo dice de la clave. Con «mm»
 * o sin unidad basta con que quepa en el diámetro o en la longitud; con «orificios», en los suyos.
 */
export function avisoDeMedida(
  medida: string | null | undefined,
  descripcion: string | null | undefined,
): string | null {
  const t = (medida ?? "").toLowerCase().replace(/(\d),(\d)/g, "$1.$2");
  const numeros = [...t.matchAll(/\d+(?:\.\d+)?/g)].map((m) => parseFloat(m[0]));
  if (!numeros.length) return null;
  const r = rangosDe(descripcion);
  const enOrificios = /orif|agujero/.test(t);
  const candidatos: Magnitud[] = enOrificios
    ? ["orificios"]
    : /mm/.test(t)
      ? ["diametro", "longitud"]
      : ["diametro", "orificios", "longitud"];
  const rangos = candidatos.flatMap((m) => (r[m] ? [{ m, rango: r[m] }] : []));
  if (!rangos.length) return null;
  const cabe = (n: number) => rangos.some(({ rango }) => n >= rango.min && n <= rango.max);
  if (numeros.every(cabe)) return null;
  // Se dice la medida que distingue a la pieza; si no hay, la primera que trae.
  const guia = rangos.find(({ rango }) => rango.max > rango.min) ?? rangos[0];
  const { min, max } = guia.rango;
  const cuanto = min === max ? `es de ${min}` : `va de ${min} a ${max}`;
  return `En el catálogo esta clave ${cuanto} ${NOMBRE_MAGNITUD[guia.m]}. Revisa, o déjalo así.`;
}

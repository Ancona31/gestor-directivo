/**
 * Normalización de lo que se transcribió de la cartilla. Regla: nunca se completa ni se adivina.
 * Lo que no se distingue queda como "?"; solo se cambian caracteres que, por la posición, no
 * pueden ser otra cosa (una "O" donde la cartilla imprime un dígito), y ese cambio se informa
 * para que el campo se entregue como dudoso.
 */

/** Marca de carácter que no se distinguió. */
export const DESCONOCIDO = "?";

/** Letras que un OCR suele confundir con dígitos. */
const LETRA_A_DIGITO: Record<string, string> = {
  O: "0",
  o: "0",
  Q: "0",
  D: "0",
  I: "1",
  i: "1",
  l: "1",
  L: "1",
  "|": "1",
  "!": "1",
  Z: "2",
  z: "2",
  S: "5",
  s: "5",
  G: "6",
  b: "6",
  T: "7",
  B: "8",
  g: "9",
  q: "9",
};

/** Dígitos que un OCR suele confundir con letras (solo para el régimen OR/ES/PE). */
const DIGITO_A_LETRA: Record<string, string> = { "0": "O", "5": "S", "3": "E", "8": "B" };
/** Para la CURP (solo comprobación): dígitos que parecen letras en posiciones de letra. */
const DIGITO_A_LETRA_CURP: Record<string, string> = {
  "0": "O",
  "1": "I",
  "2": "Z",
  "5": "S",
  "6": "G",
  "8": "B",
};

export interface DigitosNormalizados {
  texto: string;
  /** Se cambió alguna letra parecida por su dígito. */
  corregido: boolean;
  /** Había caracteres que no son ni dígito ni parecidos (quedaron como "?"). */
  extrano: boolean;
}

/** Cada carácter a dígito; "?" se conserva; lo irreconocible se vuelve "?". */
function aDigitos(texto: string): DigitosNormalizados {
  let corregido = false;
  let extrano = false;
  let salida = "";
  for (const c of texto) {
    if (/\d/.test(c) || c === DESCONOCIDO) salida += c;
    else if (LETRA_A_DIGITO[c]) {
      salida += LETRA_A_DIGITO[c];
      corregido = true;
    } else {
      salida += DESCONOCIDO;
      extrano = true;
    }
  }
  return { texto: salida, corregido, extrano };
}

export interface NssNormalizado {
  /** Los dígitos de la izquierda (deberían ser 10); puede traer "?". */
  diez: string;
  /** El verificador leído: un dígito, "?" o "" si no se leyó. */
  verificador: string;
  corregido: boolean;
  extrano: boolean;
  /** Los 10 dígitos están completos y sin "?". */
  diezCompletos: boolean;
  /** El verificador es un dígito. */
  verificadorCompleto: boolean;
}

/**
 * "9900000137 - 4" (como lo imprime la cartilla) → 10 dígitos + verificador. También acepta
 * los 11 seguidos. Quita espacios y puntos; el guion separa el verificador.
 */
export function normalizarNssLeido(texto: string | null | undefined): NssNormalizado {
  const limpio = (texto ?? "").replace(/[\s.]/g, "");
  let izquierda: string;
  let derecha: string;
  const guion = limpio.lastIndexOf("-");
  if (guion >= 0) {
    izquierda = limpio.slice(0, guion).replace(/-/g, "");
    derecha = limpio.slice(guion + 1);
  } else if (limpio.length === 11) {
    izquierda = limpio.slice(0, 10);
    derecha = limpio.slice(10);
  } else {
    izquierda = limpio;
    derecha = "";
  }
  const diez = aDigitos(izquierda);
  const verif = aDigitos(derecha);
  const verificadorRaro = verif.texto.length > 1;
  return {
    diez: diez.texto,
    verificador: verificadorRaro ? DESCONOCIDO : verif.texto,
    corregido: diez.corregido || verif.corregido,
    extrano: diez.extrano || verif.extrano || verificadorRaro,
    diezCompletos: /^\d{10}$/.test(diez.texto),
    verificadorCompleto: !verificadorRaro && /^\d$/.test(verif.texto),
  };
}

export type ParteAgregado = "digito" | "anio" | "regimen";

export interface AgregadoNormalizado {
  /** 8 caracteres si la longitud cuadra (con "?" donde no se distinguió); si no, lo leído. */
  texto: string;
  corregido: boolean;
  /** En qué partes se cambió un carácter parecido. */
  corregidoEn: ParteAgregado[];
  /** Longitud 8 y cada posición con un carácter posible o "?". */
  longitudCorrecta: boolean;
}

const REGIMENES = new Set(["OR", "ES", "PE"]);

/**
 * Agregado: dígito 1–6, M/F, año de 4 dígitos, OR/ES/PE ("1M1990OR"). Mayúsculas, sin espacios
 * ni guiones; cada posición se lleva a su clase de carácter (dígito o letra) y lo imposible
 * queda como "?".
 */
export function normalizarAgregadoLeido(texto: string | null | undefined): AgregadoNormalizado {
  const limpio = (texto ?? "").replace(/[\s\-.]/g, "");
  if (limpio.length !== 8) {
    return {
      texto: limpio.toUpperCase(),
      corregido: false,
      corregidoEn: [],
      longitudCorrecta: false,
    };
  }
  const corregidoEn = new Set<ParteAgregado>();
  const c = [...limpio];

  // Posición 1: dígito 1–6.
  let p0 = c[0];
  if (!/\d/.test(p0) && p0 !== DESCONOCIDO && LETRA_A_DIGITO[p0]) {
    p0 = LETRA_A_DIGITO[p0];
    corregidoEn.add("digito");
  }
  if (!/^[1-6]$/.test(p0)) p0 = DESCONOCIDO;

  // Posición 2: M o F (sin sustituciones: no hay confusión obvia).
  const p1 = c[1].toUpperCase();
  const sexo = p1 === "M" || p1 === "F" ? p1 : DESCONOCIDO;

  // Posiciones 3–6: año.
  const anio = aDigitos(c.slice(2, 6).join(""));
  if (anio.corregido) corregidoEn.add("anio");

  // Posiciones 7–8: régimen.
  let regimen = c
    .slice(6, 8)
    .map((x) => {
      const m = x.toUpperCase();
      if (/[A-Z]/.test(m)) return m;
      if (DIGITO_A_LETRA[x]) {
        corregidoEn.add("regimen");
        return DIGITO_A_LETRA[x];
      }
      return DESCONOCIDO;
    })
    .join("");
  if (!REGIMENES.has(regimen) && !regimen.includes(DESCONOCIDO)) {
    // Dos letras que no forman un régimen válido: no se elige uno, se marca.
    regimen = DESCONOCIDO + DESCONOCIDO;
  }

  return {
    texto: p0 + sexo + anio.texto + regimen,
    corregido: corregidoEn.size > 0,
    corregidoEn: [...corregidoEn],
    longitudCorrecta: true,
  };
}

/** Partículas que van en minúsculas dentro de un nombre ("de la Cruz"). */
const PARTICULAS = new Set(["de", "del", "la", "las", "los", "y", "e", "van", "von", "da", "di"]);

/** Una palabra en mayúscula inicial; respeta guiones ("Pérez-Gil") y apóstrofos. */
function capitalizar(palabra: string): string {
  return palabra
    .split(/([-'])/)
    .map((parte) =>
      parte === "-" || parte === "'"
        ? parte
        : parte.charAt(0).toLocaleUpperCase("es-MX") + parte.slice(1).toLocaleLowerCase("es-MX"),
    )
    .join("");
}

export interface RenglonNombreNormalizado {
  texto: string;
  /** Había caracteres que no van en un nombre (quedaron como "?"). */
  extrano: boolean;
}

/**
 * Un renglón del nombre (la cartilla lo imprime en MAYÚSCULAS) → como lo usa la app:
 * mayúscula inicial y partículas en minúscula ("PÉREZ DE LA CRUZ" → "Pérez de la Cruz").
 */
export function normalizarRenglonNombre(
  texto: string | null | undefined,
): RenglonNombreNormalizado {
  let extrano = false;
  const soloValidos = [...(texto ?? "").normalize("NFC")]
    .map((c) => {
      if (/[\p{L}\s\-'.]/u.test(c) || c === DESCONOCIDO) return c;
      extrano = true;
      return DESCONOCIDO;
    })
    .join("");
  const todas = soloValidos.replace(/\./g, ". ").trim().split(/\s+/).filter(Boolean);
  // Signos sueltos ("-", ".") no son parte de un nombre: suelen ser rayas, polvo o pliegues
  // leídos como texto. Se quitan y el renglón queda dudoso.
  const palabras = todas.filter((p) => /[\p{L}?]/u.test(p));
  if (palabras.length !== todas.length) extrano = true;
  const formateado = palabras
    .map((p, i) => {
      const minuscula = p.toLocaleLowerCase("es-MX");
      return i > 0 && PARTICULAS.has(minuscula) ? minuscula : capitalizar(p);
    })
    .join(" ");
  return { texto: formateado, extrano };
}

/**
 * Nombre completo en el orden que usa el resto de la app (nombres y luego apellidos, como
 * "Paciente Prueba 07" en el censo). Un solo lugar para cambiarlo si el dueño decide otro.
 */
export function nombreCompleto(nombres: string, apellidos: string): string {
  return [nombres, apellidos].filter((x) => x.trim() !== "").join(" ");
}

/**
 * CURP leída → 18 caracteres con cada posición en su clase (letra o dígito), cambiando los
 * parecidos (O/0, I/1, S/5, B/8, Z/2, G/6). La CURP solo sirve para COMPROBAR y únicamente se
 * usa si después de esto cumple su dígito verificador (comprobar.ts), que es lo que confirma el
 * cambio. La posición 17 (diferenciador de siglo) puede ser letra o dígito: se deja tal cual.
 */
export function normalizarCurpLeida(texto: string | null | undefined): string {
  const t = (texto ?? "").replace(/[\s\-.]/g, "").toUpperCase();
  if (t.length !== 18) return t;
  const LETRA = new Set([0, 1, 2, 3, 10, 11, 12, 13, 14, 15]);
  const DIGITO = new Set([4, 5, 6, 7, 8, 9, 17]);
  return [...t]
    .map((c, i) => {
      if (LETRA.has(i) && /\d/.test(c)) return DIGITO_A_LETRA_CURP[c] ?? c;
      if (DIGITO.has(i) && !/\d/.test(c)) return LETRA_A_DIGITO[c] ?? c;
      return c;
    })
    .join("");
}

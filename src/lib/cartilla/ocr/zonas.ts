/**
 * Lectura guiada por el layout fijo (docs/referencias/cartilla-layout.md): con las palabras de
 * una primera pasada de OCR sobre toda la hoja se ubican los rótulos impresos ("No. SEG SOCIAL",
 * "AGREGADO MEDICO", "NOMBRE:", "CURP:", "EDAD:", "AÑO") y, relativo a cada uno, la zona donde
 * está su valor. Esas zonas se vuelven a leer de una en una, con la lista de caracteres del
 * campo. Funciones puras: se prueban con palabras inventadas.
 *
 * Geometría relativa a la altura del rótulo (h), así no depende de la resolución de la foto.
 * Supuestos del layout (a confirmar con más cartillas, ver "Requiere decisión" del reporte):
 * NSS y agregado van DEBAJO de su encabezado; nombre, CURP y edad a la DERECHA de su rótulo,
 * el segundo renglón del nombre debajo del primero; el año de nacimiento DEBAJO de "AÑO".
 */
import type { Rect } from "./imagen";

export interface PalabraOcr {
  texto: string;
  confianza: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export type NombreRotulo = "nss" | "agregado" | "nombre" | "curp" | "edad" | "anio";

export type Rotulos = Partial<Record<NombreRotulo, PalabraOcr>>;

/** Mayúsculas, sin acentos ni signos (Ñ → N): para comparar rótulos. */
export function plano(texto: string): string {
  return texto
    .toUpperCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Z0-9]/g, "");
}

/** Distancia de edición (Levenshtein), acotada a cadenas cortas. */
export function distancia(a: string, b: string): number {
  const fila = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let previo = fila[0];
    fila[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temporal = fila[j];
      fila[j] = Math.min(fila[j] + 1, fila[j - 1] + 1, previo + (a[i - 1] === b[j - 1] ? 0 : 1));
      previo = temporal;
    }
  }
  return fila[b.length];
}

/** ¿La palabra es el rótulo buscado? Tolera un error de OCR en rótulos de 5+ letras. */
function parecido(palabra: string, rotulo: string): boolean {
  const p = plano(palabra);
  if (p === rotulo) return true;
  return rotulo.length >= 5 && Math.abs(p.length - rotulo.length) <= 1 && distancia(p, rotulo) <= 1;
}

const centroY = (p: { y0: number; y1: number }) => (p.y0 + p.y1) / 2;
const centroX = (p: { x0: number; x1: number }) => (p.x0 + p.x1) / 2;
const alturaDe = (p: { y0: number; y1: number }) => Math.max(1, p.y1 - p.y0);

/** ¿Dos palabras en el mismo renglón? */
function mismoRenglon(a: PalabraOcr, b: PalabraOcr): boolean {
  return Math.abs(centroY(a) - centroY(b)) < Math.max(alturaDe(a), alturaDe(b)) * 0.7;
}

function union(palabras: PalabraOcr[]): PalabraOcr {
  return {
    texto: palabras.map((p) => p.texto).join(" "),
    confianza: Math.min(...palabras.map((p) => p.confianza)),
    x0: Math.min(...palabras.map((p) => p.x0)),
    y0: Math.min(...palabras.map((p) => p.y0)),
    x1: Math.max(...palabras.map((p) => p.x1)),
    y1: Math.max(...palabras.map((p) => p.y1)),
  };
}

/**
 * Separa un rótulo pegado a su valor ("EDAD:021" → "EDAD:" y "021"), repartiendo la caja en
 * proporción al número de caracteres. Algunos motores (PaddleOCR) entregan renglones y no
 * siempre cortan entre el rótulo y el valor.
 */
export function separarRotulosPegados(palabras: PalabraOcr[]): PalabraOcr[] {
  return palabras.flatMap((p) => {
    // Solo si después del rótulo (y sus dos puntos) viene una letra o un dígito: "CURP:" solo
    // es el rótulo, no rótulo + valor.
    const m = /^(NOMBRE|CURP|EDAD)(:?)([\p{L}\p{N}].*)$/iu.exec(p.texto);
    if (!m) return [p];
    const rotulo = m[1] + m[2];
    const corte = p.x0 + ((p.x1 - p.x0) * rotulo.length) / p.texto.length;
    return [
      { ...p, texto: rotulo, x1: corte },
      { ...p, texto: m[3], x0: corte },
    ];
  });
}

/** Ubica los rótulos impresos. Si un rótulo aparece varias veces, el más arriba. */
export function buscarRotulos(todas: PalabraOcr[]): Rotulos {
  const rotulos: Rotulos = {};
  // Una caja inflada (la palabra se pegó a un borde del recuadro) se recorta a una altura
  // razonable alrededor de su centro: 1.6 veces la mediana de las palabras confiables.
  const alturas = todas
    .filter((p) => p.confianza >= 80 && /[A-Z0-9]/i.test(p.texto))
    .map(alturaDe)
    .sort((a, b) => a - b);
  const mediana = alturas.length ? alturas[Math.floor(alturas.length / 2)] : Infinity;
  const palabras = todas.map((p) => {
    const h = alturaDe(p);
    if (h <= mediana * 1.6) return p;
    // Se conserva la parte de abajo: el texto queda en la base de una caja estirada hacia arriba
    // por el borde del recuadro.
    return { ...p, y0: p.y1 - mediana };
  });
  const primero = (pred: (p: PalabraOcr) => boolean) =>
    palabras.filter(pred).sort((a, b) => a.y0 - b.y0)[0];

  // "No. SEG SOCIAL:": SOCIAL con SEG (o "No.") a su izquierda en el mismo renglón.
  const social = primero((p) => parecido(p.texto, "SOCIAL"));
  if (social) {
    const antes = palabras.filter(
      (p) =>
        p !== social &&
        mismoRenglon(p, social) &&
        p.x1 <= social.x0 + 2 &&
        social.x0 - p.x1 < alturaDe(social) * 6 &&
        ["SEG", "NO", "N0"].includes(plano(p.texto)),
    );
    rotulos.nss = union([...antes, social]);
  } else {
    // "SOCIAL" ilegible: "SEG" solo, si es la palabra exacta.
    const seg = primero((p) => plano(p.texto) === "SEG");
    if (seg) rotulos.nss = seg;
  }

  const agregado = primero((p) => parecido(p.texto, "AGREGADO"));
  if (agregado) {
    const medico = palabras.find(
      (p) =>
        p !== agregado &&
        mismoRenglon(p, agregado) &&
        parecido(p.texto, "MEDICO") &&
        p.x0 > agregado.x0,
    );
    rotulos.agregado = medico ? union([agregado, medico]) : agregado;
  }

  const nombre = primero((p) => parecido(p.texto, "NOMBRE"));
  if (nombre) rotulos.nombre = nombre;
  const curp = primero((p) => plano(p.texto) === "CURP");
  if (curp) rotulos.curp = curp;
  const edad = primero((p) => plano(p.texto) === "EDAD");
  if (edad) rotulos.edad = edad;
  // "AÑO" (o "ANO" si se perdió la tilde) con "MES" a su izquierda en el mismo renglón.
  const anio = palabras.find(
    (p) =>
      ["ANO", "AN0"].includes(plano(p.texto)) &&
      palabras.some((m) => plano(m.texto) === "MES" && mismoRenglon(m, p) && m.x1 < p.x0),
  );
  if (anio) rotulos.anio = anio;
  return rotulos;
}

export type NombreZona = "nss" | "agregado" | "apellidos" | "nombres" | "curp" | "edad" | "anio";

export interface Zona {
  rect: Rect;
  /**
   * De dónde salió: palabras junto al rótulo, solo la geometría del rótulo, o la forma del valor
   * (rótulo ilegible).
   */
  origen: "palabras" | "geometria" | "forma";
  /** Lo que leyó la primera pasada en esa zona (respaldo si la segunda no lee nada). */
  textoPrevio: string;
}

export type Zonas = Partial<Record<NombreZona, Zona>>;

function rectDePalabras(palabras: PalabraOcr[], margen: number): Rect {
  const u = union(palabras);
  return {
    x: u.x0 - margen,
    y: u.y0 - margen,
    ancho: u.x1 - u.x0 + margen * 2,
    alto: u.y1 - u.y0 + margen * 2,
  };
}

/** Palabras dentro de una región (por su centro), en orden de lectura. */
function enRegion(
  palabras: PalabraOcr[],
  excluir: Set<PalabraOcr>,
  r: { x0: number; y0: number; x1: number; y1: number },
): PalabraOcr[] {
  return palabras
    .filter((p) => !excluir.has(p))
    .filter((p) => {
      const cx = centroX(p);
      const cy = centroY(p);
      return cx >= r.x0 && cx <= r.x1 && cy >= r.y0 && cy <= r.y1;
    })
    .sort((a, b) => a.x0 - b.x0);
}

/** Primer renglón de palabras (las más arriba y las que van con ellas). */
function primerRenglon(palabras: PalabraOcr[]): PalabraOcr[] {
  if (palabras.length === 0) return [];
  const arriba = [...palabras].sort((a, b) => centroY(a) - centroY(b))[0];
  return palabras.filter((p) => mismoRenglon(p, arriba)).sort((a, b) => a.x0 - b.x0);
}

/** Palabras en el mismo renglón que el rótulo, de izquierda a derecha. */
function renglonDe(rotulo: PalabraOcr, palabras: PalabraOcr[]): PalabraOcr[] {
  return palabras.filter((p) => mismoRenglon(p, rotulo)).sort((a, b) => a.x0 - b.x0);
}

/** Corta un renglón donde hay un hueco grande (fin del valor). */
function hastaHueco(renglon: PalabraOcr[], hueco: number): PalabraOcr[] {
  const salida: PalabraOcr[] = [];
  for (const p of renglon) {
    const previo = salida.at(-1);
    if (previo && p.x0 - previo.x1 > hueco) break;
    salida.push(p);
  }
  return salida;
}

/**
 * Zona de un valor. Con palabras de la primera pasada, el rectángulo sale de ellas. En los
 * renglones largos (nombre, CURP) se `ensancha` al ancho esperado por el layout: si un sello
 * partió el renglón, la primera pasada pudo quedarse con un pedazo y la segunda debe verlo
 * completo. En los valores cortos (NSS, agregado, casillas) no: el aire de más mete basura.
 */
function zona(
  palabras: PalabraOcr[],
  esperado: Rect,
  margen: number,
  { ensanchar = false }: { ensanchar?: boolean } = {},
): Zona {
  if (palabras.length === 0) return { rect: esperado, origen: "geometria", textoPrevio: "" };
  const u = union(palabras);
  // La altura y el centro salen de la palabra MÁS BAJA: si una se pegó a un borde del recuadro,
  // su caja viene estirada y metería otro renglón en la zona.
  // Solo palabras con 2+ letras o dígitos: un guion o un punto son bajitos y engañan.
  const conTexto = palabras.filter((p) => (p.texto.match(/[\p{L}\p{N}]/gu) ?? []).length >= 2);
  const ref = [...(conTexto.length ? conTexto : palabras)].sort(
    (a, b) => alturaDe(a) - alturaDe(b),
  )[0];
  const hRef = alturaDe(ref);
  const cy = centroY(ref);
  // Margen al menos de media altura del valor (suele ir en letra más grande que el rótulo).
  margen = Math.max(margen, hRef * 0.5);
  // A los lados, más aire: la caja de la palabra puede quedarse corta en la última letra.
  const lado = Math.max(margen, hRef * 0.8);
  const x0 = ensanchar ? Math.min(u.x0 - lado, esperado.x) : u.x0 - lado;
  const x1 = ensanchar ? Math.max(u.x1 + lado, esperado.x + esperado.ancho) : u.x1 + lado;
  return {
    rect: { x: x0, y: cy - hRef / 2 - margen, ancho: x1 - x0, alto: hRef + margen * 2 },
    origen: "palabras",
    textoPrevio: palabras.map((p) => p.texto).join(" "),
  };
}

/** Zonas de cada valor a partir de los rótulos y las palabras de la primera pasada. */
export function zonasDeValores(palabras: PalabraOcr[], rotulos: Rotulos, ancho: number): Zonas {
  const zonas: Zonas = {};
  const usados = new Set<PalabraOcr>(palabras.filter((p) => esRotulo(p)));

  // NSS: debajo de su encabezado, hasta donde empieza "AGREGADO MEDICO".
  if (rotulos.nss) {
    const L = rotulos.nss;
    const h = alturaDe(L);
    const limite =
      rotulos.agregado && rotulos.agregado.x0 > L.x1
        ? rotulos.agregado.x0 - h * 0.5
        : L.x0 + h * 22;
    const region = { x0: L.x0 - h * 2, y0: L.y1, x1: limite, y1: L.y1 + h * 4 };
    const valor = hastaHueco(primerRenglon(enRegion(palabras, usados, region)), h * 3);
    zonas.nss = zona(
      valor,
      { x: L.x0 - h, y: L.y1, ancho: limite - L.x0 + h, alto: h * 3 },
      h * 0.6,
    );
  }

  // Agregado: debajo de su encabezado.
  if (rotulos.agregado) {
    const A = rotulos.agregado;
    const h = alturaDe(A);
    const region = { x0: A.x0 - h * 2, y0: A.y1, x1: A.x1 + h * 6, y1: A.y1 + h * 4 };
    const valor = hastaHueco(primerRenglon(enRegion(palabras, usados, region)), h * 2);
    zonas.agregado = zona(
      valor.slice(0, 1),
      { x: A.x0 - h, y: A.y1, ancho: A.x1 - A.x0 + h * 4, alto: h * 3 },
      h * 0.6,
    );
  }

  // Respaldo por la forma del valor, si el encabezado no se leyó (desenfoque, sello): NSS y
  // agregado son las únicas cadenas de su forma en la parte de arriba de la hoja, encima de
  // "NOMBRE:". Solo se usan si la forma es inconfundible.
  if (!zonas.nss || !zonas.agregado) {
    const techo = rotulos.nombre ? rotulos.nombre.y0 : Infinity;
    const arriba = palabras.filter((p) => !usados.has(p) && p.y1 < techo);
    if (!zonas.nss) {
      const diez = arriba.find((p) => /^[0-9OIl]{10}$/.test(p.texto.replace(/[\s.]/g, "")));
      if (diez) {
        const h = alturaDe(diez);
        const renglon = palabras
          .filter((p) => mismoRenglon(p, diez) && p.x0 >= diez.x0 && p.x0 - diez.x1 < h * 3)
          .sort((a, b) => a.x0 - b.x0);
        const valor = hastaHueco(renglon, h * 1.5).filter((p) => /^[0-9OIl\-–]+$/.test(p.texto));
        // El verificador va 4 caracteres después (" - 7"): la zona se ensancha a lo esperado
        // por si la primera pasada no lo vio.
        const anchoCaracter = (diez.x1 - diez.x0) / 10;
        const esperado = rectDePalabras([diez], 0);
        esperado.ancho = anchoCaracter * 15;
        zonas.nss = zona(valor, esperado, h * 0.4, { ensanchar: true });
        zonas.nss.origen = "forma";
      }
    }
    if (!zonas.agregado) {
      const agr = arriba.find((p) => /^[1-6IL][MF][0-9OSB]{4}[A-Z0-9]{2}$/.test(plano(p.texto)));
      if (agr) {
        zonas.agregado = zona([agr], rectDePalabras([agr], 0), alturaDe(agr) * 0.4);
        zonas.agregado.origen = "forma";
      }
    }
  }

  // Nombre: primer renglón a la derecha de "NOMBRE:", el segundo debajo, alineado con él.
  if (rotulos.nombre) {
    const N = rotulos.nombre;
    const h = alturaDe(N);
    const derecha = Math.min(ancho, N.x1 + h * 45);
    const r1 = { x0: N.x1, y0: N.y0 - h * 1.2, x1: derecha, y1: N.y1 + h * 1.2 };
    const linea1 = hastaHueco(renglonDe(N, enRegion(palabras, usados, r1)), h * 4);
    zonas.apellidos = zona(
      linea1,
      { x: N.x1 + h * 0.3, y: N.y0 - h, ancho: Math.min(h * 38, ancho - N.x1), alto: h * 3 },
      h * 0.5,
      { ensanchar: true },
    );
    const base = linea1.length
      ? union(linea1)
      : { x0: N.x1, y0: N.y0, x1: N.x1 + h * 20, y1: N.y1 };
    const hl = alturaDe(base);
    const r2 = { x0: base.x0 - h * 2, y0: base.y1 + hl * 0.3, x1: derecha, y1: base.y1 + hl * 2.2 };
    const linea2 = hastaHueco(primerRenglon(enRegion(palabras, usados, r2)), h * 4).filter(
      (p) => p.x0 < base.x0 + h * 8,
    );
    const todas2 = linea2.length
      ? hastaHueco(
          enRegion(palabras, usados, r2).filter((p) => mismoRenglon(p, linea2[0])),
          h * 4,
        )
      : [];
    zonas.nombres = zona(
      todas2,
      {
        x: base.x0 - h * 0.5,
        y: base.y1 + hl * 0.2,
        ancho: Math.min(h * 38, ancho - base.x0),
        alto: hl * 1.6,
      },
      h * 0.5,
      { ensanchar: true },
    );
  }

  // CURP: a la derecha de "CURP:", 18 caracteres (puede venir partida en pedazos).
  if (rotulos.curp) {
    const C = rotulos.curp;
    const h = alturaDe(C);
    const limite = rotulos.edad && mismoRenglon(rotulos.edad, C) ? rotulos.edad.x0 : C.x1 + h * 40;
    const r = { x0: C.x1, y0: C.y0 - h * 1.2, x1: limite, y1: C.y1 + h * 1.2 };
    const valor = hastaHueco(renglonDe(C, enRegion(palabras, usados, r)), h * 2.5);
    zonas.curp = zona(
      valor,
      {
        x: C.x1 + h * 0.3,
        y: C.y0 - h,
        ancho: Math.min(h * 26, limite - C.x1 - h * 0.5),
        alto: h * 3,
      },
      h * 0.5,
      { ensanchar: true },
    );
  }

  // Edad: casillas a la derecha de "EDAD:".
  if (rotulos.edad) {
    const E = rotulos.edad;
    const h = alturaDe(E);
    const r = { x0: E.x1, y0: E.y0 - h * 1.2, x1: E.x1 + h * 12, y1: E.y1 + h * 1.2 };
    const valor = hastaHueco(renglonDe(E, enRegion(palabras, usados, r)), h * 3);
    zonas.edad = zona(
      valor,
      { x: E.x1 + h * 0.3, y: E.y0 - h, ancho: h * 10, alto: h * 3 },
      h * 0.6,
    );
  }

  // Año de nacimiento: casillas debajo de "AÑO".
  if (rotulos.anio) {
    const Y = rotulos.anio;
    const h = alturaDe(Y);
    const r = { x0: Y.x0 - h * 3, y0: Y.y1, x1: Y.x1 + h * 4, y1: Y.y1 + h * 4 };
    const valor = hastaHueco(primerRenglon(enRegion(palabras, usados, r)), h * 2);
    zonas.anio = zona(
      valor,
      { x: Y.x0 - h * 2.5, y: Y.y1, ancho: Y.x1 - Y.x0 + h * 6, alto: h * 3 },
      h * 0.6,
    );
  }
  // Los valores que van a la DERECHA de su rótulo no empiezan antes de que termine el rótulo
  // (el margen de la zona metería los dos puntos de "NOMBRE:" como una letra más).
  const despuesDe: [NombreZona, PalabraOcr | undefined][] = [
    ["apellidos", rotulos.nombre],
    ["curp", rotulos.curp],
    ["edad", rotulos.edad],
  ];
  for (const [nombre, rotulo] of despuesDe) {
    const z = zonas[nombre];
    if (!z || !rotulo) continue;
    const inicio = rotulo.x1 + alturaDe(rotulo) * 0.15;
    if (z.rect.x < inicio) {
      z.rect = { ...z.rect, ancho: z.rect.ancho - (inicio - z.rect.x), x: inicio };
    }
  }
  return zonas;
}

/** Palabras que son rótulos impresos (no se toman como valores). */
function esRotulo(p: PalabraOcr): boolean {
  const t = plano(p.texto);
  return [
    "NO",
    "SEG",
    "SOCIAL",
    "AGREGADO",
    "MEDICO",
    "NOMBRE",
    "CURP",
    "EDAD",
    "DIA",
    "MES",
    "ANO",
    "IDENTIFICACION",
    "UNIDAD",
    "HORARIO",
    "CONSULTORIO",
    "DOMICILIO",
  ].includes(t);
}

/** Cuántos rótulos se encontraron: con menos de 3, la foto no parece cartilla. */
export function cuantosRotulos(r: Rotulos): number {
  return Object.values(r).filter(Boolean).length;
}

/** Caracteres que puede tener cada valor (lista blanca de Tesseract). */
export const LISTA_BLANCA: Record<NombreZona, string> = {
  nss: "0123456789-",
  agregado: "0123456789MFORESP",
  apellidos: "ABCDEFGHIJKLMNÑOPQRSTUVWXYZÁÉÍÓÚÜ '-.",
  nombres: "ABCDEFGHIJKLMNÑOPQRSTUVWXYZÁÉÍÓÚÜ '-.",
  curp: "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789",
  edad: "0123456789",
  anio: "0123456789",
};

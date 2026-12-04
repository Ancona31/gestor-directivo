/**
 * Texto que cabe completo en una caja de ancho fijo (cabeceras del censo impreso y de los formatos):
 * se parte en renglones por palabras y, si no cabe en los renglones permitidos, se reduce la letra
 * de décima en décima hasta un mínimo. Se mide con el avance de Inter SemiBold de la fuente
 * incrustada (`anchoTextoSemi`), que es igual o más ancho que la regular: si cabe medido así, cabe
 * impreso. Los renglones se dibujan tal cual salen de aquí (un `Text` por renglón), así el motor no
 * vuelve a partirlos ni los corta.
 */
import { anchoTextoSemi } from "./plantillas/censo-estilos";

export interface TextoAjustado {
  tamano: number;
  renglones: string[];
  /** false: ni con la letra mínima cupo en los renglones permitidos (el último lleva «…»). */
  cabe: boolean;
}

/** Ancho de un texto con interletraje (`espaciado` pt entre letras, como `letterSpacing`). */
export function anchoTexto(texto: string, tamano: number, espaciado = 0): number {
  return anchoTextoSemi(texto, tamano) + espaciado * [...texto].length;
}

/** Parte en renglones por palabras (una palabra más ancha que la caja va sola en su renglón). */
export function partirRenglones(
  texto: string,
  ancho: number,
  tamano: number,
  espaciado = 0,
): string[] {
  const palabras = texto.split(/\s+/).filter(Boolean);
  const renglones: string[] = [];
  let actual = "";
  for (const p of palabras) {
    const prueba = actual ? `${actual} ${p}` : p;
    if (!actual || anchoTexto(prueba, tamano, espaciado) <= ancho) actual = prueba;
    else {
      renglones.push(actual);
      actual = p;
    }
  }
  if (actual) renglones.push(actual);
  return renglones;
}

const cabeEn = (renglones: string[], ancho: number, tamano: number, espaciado: number) =>
  renglones.every((r) => anchoTexto(r, tamano, espaciado) <= ancho);

/**
 * La letra más grande (de `maximo` a `minimo`, en décimas) con la que `texto` cabe en `ancho`
 * puntos y como mucho `maxRenglones` renglones. Si ni con la mínima cabe, la mínima con el último
 * renglón recortado con «…» (nunca se encima ni se sale de la caja).
 */
export function ajustarTexto(
  texto: string,
  ancho: number,
  {
    maximo,
    minimo,
    maxRenglones,
    espaciado = 0,
  }: {
    maximo: number;
    minimo: number;
    maxRenglones: number;
    /** Interletraje por punto de letra (se escala con ella). */
    espaciado?: number;
  },
): TextoAjustado {
  const limpio = texto.replace(/\s+/g, " ").trim();
  for (let t = maximo; t >= minimo - 1e-9; t = Math.round((t - 0.1) * 100) / 100) {
    const e = espaciado * t;
    const r = partirRenglones(limpio, ancho, t, e);
    if (r.length <= maxRenglones && cabeEn(r, ancho, t, e))
      return { tamano: t, renglones: r, cabe: true };
  }
  const e = espaciado * minimo;
  const r = partirRenglones(limpio, ancho, minimo, e);
  const quedan = r.slice(0, maxRenglones);
  let ultimo =
    quedan.length < r.length
      ? `${quedan[quedan.length - 1]} ${r.slice(quedan.length).join(" ")}`
      : (quedan[quedan.length - 1] ?? "");
  if (anchoTexto(ultimo, minimo, e) > ancho) {
    while (ultimo.length > 1 && anchoTexto(`${ultimo}…`, minimo, e) > ancho)
      ultimo = ultimo.slice(0, -1);
    ultimo = `${ultimo.trimEnd()}…`;
  }
  return { tamano: minimo, renglones: [...quedan.slice(0, -1), ultimo], cabe: false };
}

/**
 * «Guardia de hoy» en una celda de `renglones` renglones: «Guardia A · Ana (R4), Beto (R2), Caro
 * (R1) · falta: Dani». Si no cabe completa, quita nombres del final y lo dice: «Guardia A · Ana
 * (R4), Beto (R2) y 1 más · falta: Dani»; si aún no cabe, la lista de faltantes se vuelve cuenta
 * («falta: 2»). Prefiere un renglón con dos o más nombres; si no, usa los renglones que hay. Si ni
 * un nombre cabe, «Guardia A · 5 residentes». Nunca se corta a media palabra ni a media lista.
 */
export function guardiaQueCabe(
  texto: string,
  ancho: number,
  tamano: number,
  renglones = 1,
): string {
  const entra = (t: string, n: number) =>
    n === 1
      ? anchoTextoSemi(t, tamano) <= ancho
      : partirRenglones(t, ancho, tamano).length <= n &&
        partirRenglones(t, ancho, tamano).every((r) => anchoTextoSemi(r, tamano) <= ancho);
  if (entra(texto, 1)) return texto;
  const partes = texto.split(" · ");
  const iNombres = partes.findIndex((p, i) => i > 0 && !p.startsWith("falta: "));
  const iFalta = partes.findIndex((p) => p.startsWith("falta: "));
  if (iNombres < 0) return texto;
  const nombres = partes[iNombres].split(", ");
  const faltan = iFalta >= 0 ? partes[iFalta].slice("falta: ".length).split(", ") : [];
  const faltaOpciones = iFalta >= 0 ? [partes[iFalta], `falta: ${faltan.length}`] : [null];
  const armar = (k: number, falta: string | null) => {
    const lista =
      k === nombres.length
        ? nombres.join(", ")
        : `${nombres.slice(0, k).join(", ")} y ${nombres.length - k} más`;
    return partes
      .map((p, i) => (i === iNombres ? lista : i === iFalta ? falta : p))
      .filter((p): p is string => p !== null)
      .join(" · ");
  };
  for (const [n, desde] of [
    [1, 2],
    [renglones, 1],
  ] as const)
    for (let k = nombres.length; k >= desde; k--)
      for (const falta of faltaOpciones) if (entra(armar(k, falta), n)) return armar(k, falta);
  const cuenta = partes
    .map((p, i) =>
      i === iNombres
        ? `${nombres.length} ${nombres.length === 1 ? "residente" : "residentes"}`
        : i === iFalta
          ? `falta: ${faltan.length}`
          : p,
    )
    .join(" · ");
  return cuenta;
}

/**
 * La cama en su celda del impreso (censo y formatos). Desde 0500 se captura con 8 caracteres como
 * mucho, y aun «WWWWWWWW» o «AISLADO3» tienen que leerse completas sin salirse: primero en un
 * renglón con la letra más grande que quepa (hasta `minimo`); si ni así, en dos renglones (tras el
 * guion o el espacio más cercano a la mitad; si no hay, a la mitad) con la letra que quepa. Una
 * cama de antes de 0500 más larga que eso sale en la letra mínima con «…» (nunca se sale).
 * Con `alto` (pt de texto que la fila ya tiene, con interlineado 1.05), los dos renglones no la
 * hacen crecer: su letra se limita a `alto / 2.1`, aunque quede por debajo de `minimo`.
 */
export function ajustarCama(
  cama: string,
  ancho: number,
  { maximo, minimo, alto }: { maximo: number; minimo: number; alto?: number },
): TextoAjustado {
  const limpio = cama.replace(/\s+/g, " ").trim();
  const escalera = (desde: number, hasta: number) => {
    const r: number[] = [];
    for (let t = desde; t >= hasta - 1e-9; t = Math.round((t - 0.1) * 100) / 100) r.push(t);
    return r;
  };
  for (const t of escalera(maximo, minimo))
    if (anchoTexto(limpio, t) <= ancho) return { tamano: t, renglones: [limpio], cabe: true };
  const partes = partirCama(limpio);
  const tope = alto === undefined ? maximo : Math.floor((alto / 2.1) * 10) / 10;
  for (const t of escalera(Math.min(maximo, tope), Math.min(minimo, tope)))
    if (partes.every((r) => anchoTexto(r, t) <= ancho))
      return { tamano: t, renglones: partes, cabe: true };
  const recortar = (r: string) => {
    if (anchoTexto(r, minimo) <= ancho) return r;
    let x = r;
    while (x.length > 1 && anchoTexto(`${x}…`, minimo) > ancho) x = x.slice(0, -1);
    return `${x}…`;
  };
  return { tamano: minimo, renglones: partes.map(recortar), cabe: false };
}

/** Dos renglones de una cama: tras el guion o el espacio más cercano a la mitad, o a la mitad. */
export function partirCama(cama: string): string[] {
  const letras = [...cama];
  const n = letras.length;
  if (n < 2) return [cama];
  const mitad = n / 2;
  let corte = -1;
  for (let i = 1; i < n; i++) {
    const antes = letras[i - 1];
    if (
      (antes === "-" || antes === " ") &&
      (corte < 0 || Math.abs(i - mitad) < Math.abs(corte - mitad))
    )
      corte = i;
  }
  if (corte < 0) corte = Math.ceil(mitad);
  return [letras.slice(0, corte).join("").trim(), letras.slice(corte).join("").trim()].filter(
    Boolean,
  );
}
